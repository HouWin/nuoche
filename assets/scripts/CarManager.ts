import { Component, instantiate, Node, Prefab, _decorator } from 'cc';
import { Car } from './Car';
import { GameEvents, GameEventType } from './GameEvents';
import type { GameEventPayloadMap } from './GameEvents';
import { VehicleState } from './GameEnums';
import type { LevelConfig } from './LevelConfig';
import { ParkingManager } from './ParkingManager';
import type { ParkingReservation } from './ParkingManager';

const { ccclass, property } = _decorator;

/**
 * 创建并调度车辆，通过 ParkingManager 获取车位，不依赖 GameManager。
 */
@ccclass('CarManager')
export class CarManager extends Component {
    @property({ type: Node, tooltip: '路线点和停车位坐标所参照的地图节点' })
    public mapNode: Node | null = null;

    @property({ type: Node, tooltip: '车辆节点父节点；留空时直接使用地图节点' })
    public vehicleRoot: Node | null = null;

    @property({ type: Prefab, tooltip: '根节点上挂有 Car 组件的车辆预制体' })
    public carPrefab: Prefab | null = null;

    @property({ type: ParkingManager })
    public parkingManager: ParkingManager | null = null;

    @property({ tooltip: '车辆完成整段路线并到达停车位的总时长' })
    public moveDuration = 1;

    private readonly _cars = new Map<string, Car>();
    private _initialized = false;
    private _gameStarted = false;
    private _lastParkingFullState: boolean | null = null;

    protected onLoad(): void {
        GameEvents.on(
            GameEventType.LevelReady,
            this.handleLevelReady,
            this,
        );
        GameEvents.on(GameEventType.GameStarted, this.handleGameStarted, this);
        GameEvents.on(GameEventType.GameEnded, this.handleGameEnded, this);
    }

    protected onDestroy(): void {
        GameEvents.offAll(this);

        this._cars.forEach((car) => {
            car.dispose();
            car.node.destroy();
        });
        this._cars.clear();
        this.parkingManager?.reset();
        this._initialized = false;
        this._gameStarted = false;
    }

    public getCar(vehicleId: string): Car | undefined {
        return this._cars.get(vehicleId);
    }

    public departCar(vehicleId: string): boolean {
        const car = this._cars.get(vehicleId);
        const parkingManager = this.parkingManager;
        if (
            !car
            || car.state !== VehicleState.Parked
            || car.remainingCapacity > 0
            || !parkingManager
        ) {
            return false;
        }

        if (!car.beginDeparture()) {
            return false;
        }

        if (!parkingManager.releaseOccupiedSlot(vehicleId)) {
            car.cancelDeparture();
            console.error(`[CarManager] 无法释放车辆 "${vehicleId}" 占用的停车位。`);
            return false;
        }

        if (!car.finishDeparture()) {
            console.error(`[CarManager] 车辆 "${vehicleId}" 无法完成离场状态切换。`);
            return false;
        }

        this.resetParkingFullNotificationIfAvailable();
        return true;
    }

    private handleLevelReady(
        payload: GameEventPayloadMap[GameEventType.LevelReady],
    ): void {
        this.initializeLevel(payload.levelConfig);
    }

    private handleGameStarted(): void {
        this._gameStarted = true;
    }

    private handleGameEnded(): void {
        this._gameStarted = false;
    }

    private initializeLevel(config: LevelConfig): void {
        if (this._initialized) {
            console.error('[CarManager] 车辆已经初始化，不能重复初始化。');
            return;
        }

        const mapNode = this.mapNode;
        const prefab = this.carPrefab;
        const parkingManager = this.parkingManager;
        const vehicleParent = this.vehicleRoot ?? mapNode;

        if (!mapNode || !prefab || !parkingManager || !vehicleParent) {
            console.error('[CarManager] 请绑定地图节点、车辆预制体和 ParkingManager。');
            return;
        }

        if (!Number.isFinite(this.moveDuration) || this.moveDuration <= 0) {
            console.error('[CarManager] moveDuration 必须是大于 0 的有效数字。');
            return;
        }

        if (
            !Array.isArray(config.parkingSlotPositions)
            || config.parkingSlotPositions.length !== config.parkingSlotCount
            || config.parkingSlotPositions.some(
                (position) => !position || !Number.isFinite(position.x) || !Number.isFinite(position.y),
            )
        ) {
            console.error('[CarManager] 停车位坐标必须有效，且数量须与 parkingSlotCount 一致。');
            return;
        }

        if (!parkingManager.initialize(config.parkingSlotCount, config.parkingSlotPositions)) {
            return;
        }

        const createdCars: Car[] = [];
        for (const vehicleData of config.vehicles) {
            const carNode = instantiate(prefab);
            carNode.setParent(vehicleParent);

            const car = carNode.getComponent(Car);
            if (!car) {
                console.error('[CarManager] Car.prefab 根节点必须挂载 Car 组件。');
                carNode.destroy();
                this.abortInitialization(createdCars);
                return;
            }

            const initialized = car.initialize(
                vehicleData,
                mapNode,
                this.handleCarSelected,
                this.handleCarDestroyed,
            );
            if (!initialized) {
                car.dispose();
                carNode.destroy();
                this.abortInitialization(createdCars);
                return;
            }

            createdCars.push(car);
            this._cars.set(vehicleData.id, car);
        }

        this._initialized = true;
    }

    private handleCarSelected = (car: Car): void => {
        if (
            !this._initialized
            || !this._gameStarted
            || this._lastParkingFullState !== null
            || car.state !== VehicleState.Idle
        ) {
            return;
        }

        const parkingManager = this.parkingManager;
        if (!parkingManager) {
            console.error('[CarManager] ParkingManager 引用丢失。');
            return;
        }

        // 先预约，预约中的车位也不可再次分配；动画完成后才提交为实际占用。
        const reservation = parkingManager.reserveFreeSlot(car.vehicleId);
        if (!reservation) {
            this.reportParkingFull(car.vehicleId);
            return;
        }

        const started = car.moveToParking(
            reservation.position,
            this.moveDuration,
            (completedCar) => this.handleCarMovementCompleted(completedCar, reservation),
            () => this.handleCarMovementCancelled(reservation),
        );

        if (!started) {
            if (!parkingManager.releaseReservation(reservation)) {
                console.error(`[CarManager] 无法释放车辆 "${car.vehicleId}" 的停车位预约。`);
                return;
            }

            this.resetParkingFullNotificationIfAvailable();
        }
    };

    private handleCarMovementCompleted(
        car: Car,
        reservation: ParkingReservation,
    ): void {
        const parkingManager = this.parkingManager;
        if (!parkingManager || !parkingManager.occupyReservation(reservation)) {
            console.error(`[CarManager] 车辆 "${car.vehicleId}" 的停车位预约已失效。`);
            parkingManager?.releaseReservation(reservation);
            car.cancelMovement();
            return;
        }

        if (!car.markParked()) {
            console.error(`[CarManager] 车辆 "${car.vehicleId}" 无法切换到停车状态。`);
            parkingManager.releaseOccupiedSlot(car.vehicleId);
            car.cancelMovement();
            return;
        }

        GameEvents.emit(GameEventType.VehicleParked, {
            vehicleId: car.vehicleId,
            parkingSlotIndex: reservation.slotIndex,
        });

        if (!parkingManager.hasAvailableSlot) {
            this.reportParkingFull(car.vehicleId);
        }
    }

    private handleCarMovementCancelled(reservation: ParkingReservation): void {
        const parkingManager = this.parkingManager;
        if (!parkingManager?.releaseReservation(reservation)) {
            console.error(
                `[CarManager] 无法释放车辆 "${reservation.vehicleId}" 的停车位预约。`,
            );
            return;
        }
        this.resetParkingFullNotificationIfAvailable();
    }

    private handleCarDestroyed(car: Car): void {
        this._cars.delete(car.vehicleId);
        if (
            car.state === VehicleState.Parked
            && !this.parkingManager?.releaseOccupiedSlot(car.vehicleId)
        ) {
            console.error(`[CarManager] 无法释放车辆 "${car.vehicleId}" 占用的停车位。`);
            return;
        }
        this.resetParkingFullNotificationIfAvailable();
    }

    private reportParkingFull(vehicleId: string): void {
        const allSlotsOccupied = this.parkingManager?.isFull ?? false;
        if (this._lastParkingFullState === allSlotsOccupied) {
            return;
        }

        this._lastParkingFullState = allSlotsOccupied;
        GameEvents.emit(GameEventType.ParkingFull, {
            vehicleId,
            allSlotsOccupied,
        });
    }

    private resetParkingFullNotificationIfAvailable(): void {
        if (this.parkingManager?.hasAvailableSlot) {
            this._lastParkingFullState = null;
        }
    }

    private abortInitialization(createdCars: Car[]): void {
        createdCars.forEach((car) => {
            this._cars.delete(car.vehicleId);
            car.dispose();
            car.node.destroy();
        });
        this.parkingManager?.reset();
    }
}
