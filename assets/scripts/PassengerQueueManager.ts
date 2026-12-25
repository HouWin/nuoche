import { Component, instantiate, Node, Prefab, Vec3, _decorator } from 'cc';
import { Car } from './Car';
import { CarManager } from './CarManager';
import { GameEvents, GameEventType } from './GameEvents';
import type { GameEventPayloadMap } from './GameEvents';
import { Passenger } from './Passenger';
import type { LevelConfig } from './LevelConfig';

const { ccclass, property } = _decorator;

/**
 * 按关卡数组顺序维护乘客队列；上车资格和容量由 Car 确认。
 */
@ccclass('PassengerQueueManager')
export class PassengerQueueManager extends Component {
    @property({ type: Prefab, tooltip: '根节点挂有 Passenger 组件的乘客预制体' })
    public passengerPrefab: Prefab | null = null;

    @property({ type: Node, tooltip: '乘客显示队列的父节点' })
    public queueRoot: Node | null = null;

    @property({ type: CarManager, tooltip: '用于按车辆 ID 查询已停靠车辆的 CarManager' })
    public carManager: CarManager | null = null;

    @property({ tooltip: '相邻乘客在 queueRoot 本地坐标中的水平间距' })
    public passengerSpacing = 80;

    private _allPassengers: Passenger[] = [];
    private _queue: Passenger[] = [];
    private _initialized = false;

    public get remainingPassengerCount(): number {
        return this._queue.length;
    }

    protected onLoad(): void {
        GameEvents.on(GameEventType.LevelReady, this.handleLevelReady, this);
        GameEvents.on(GameEventType.VehicleParked, this.handleVehicleParked, this);
    }

    protected onDestroy(): void {
        GameEvents.offAll(this);
        this.clearQueue();
    }

    public peekNextPassenger(): Passenger | null {
        return this._queue[0] ?? null;
    }

    public tryBoardNextPassenger(vehicle: Car): boolean {
        if (!this._initialized) {
            return false;
        }

        const passenger = this.peekNextPassenger();
        if (
            !passenger
            || passenger.color !== vehicle.color
            || vehicle.remainingCapacity <= 0
        ) {
            return false;
        }

        if (!passenger.markBoarded()) {
            return false;
        }

        if (!vehicle.tryAddPassenger(passenger.color)) {
            passenger.resetToWaiting();
            return false;
        }

        this._queue.shift();
        this.layoutQueue();
        return true;
    }

    public resetQueue(): boolean {
        if (!this._initialized) {
            return false;
        }

        for (const passenger of this._allPassengers) {
            if (!passenger.resetToWaiting()) {
                console.error('[PassengerQueueManager] 无法重置乘客状态。');
                return false;
            }
        }

        this._queue = this._allPassengers.slice();
        this.layoutQueue();
        return true;
    }

    public clearQueue(): void {
        this._allPassengers.forEach((passenger) => passenger.node.destroy());
        this._allPassengers = [];
        this._queue = [];
        this._initialized = false;
    }

    public initializeQueue(config: LevelConfig): boolean {
        this.clearQueue();

        const prefab = this.passengerPrefab;
        const root = this.queueRoot;
        if (!prefab || !root) {
            console.error('[PassengerQueueManager] 请绑定乘客预制体和队列父节点。');
            return false;
        }

        if (!config || !Array.isArray(config.passengerQueue)) {
            console.error('[PassengerQueueManager] 关卡乘客队列必须是数组。');
            return false;
        }

        if (!Number.isFinite(this.passengerSpacing) || this.passengerSpacing <= 0) {
            console.error('[PassengerQueueManager] passengerSpacing 必须是大于 0 的有效数字。');
            return false;
        }

        const createdPassengers: Passenger[] = [];
        for (const passengerData of config.passengerQueue) {
            const passengerNode = instantiate(prefab);
            passengerNode.setParent(root);

            const passenger = passengerNode.getComponent(Passenger);
            if (!passenger) {
                console.error('[PassengerQueueManager] Passenger.prefab 根节点必须挂载 Passenger 组件。');
                passengerNode.destroy();
                this.destroyPassengers(createdPassengers);
                return false;
            }

            if (!passenger.initialize(passengerData)) {
                passengerNode.destroy();
                this.destroyPassengers(createdPassengers);
                return false;
            }

            createdPassengers.push(passenger);
        }

        this._allPassengers = createdPassengers;
        this._queue = createdPassengers.slice();
        this._initialized = true;
        this.layoutQueue();
        return true;
    }

    private handleLevelReady(
        payload: GameEventPayloadMap[GameEventType.LevelReady],
    ): void {
        this.initializeQueue(payload.levelConfig);
    }

    private handleVehicleParked(
        payload: GameEventPayloadMap[GameEventType.VehicleParked],
    ): void {
        const carManager = this.carManager;
        if (!carManager) {
            console.error('[PassengerQueueManager] 请绑定 CarManager。');
            return;
        }

        const vehicle = carManager.getCar(payload.vehicleId);
        if (!vehicle) {
            console.error(`[PassengerQueueManager] 找不到车辆 "${payload.vehicleId}"。`);
            return;
        }

        while (this.tryBoardNextPassenger(vehicle)) {
            // 每次成功后重新读取队首，保持 FIFO。
        }
    }

    private layoutQueue(): void {
        const count = this._queue.length;
        const totalWidth = Math.max(0, count - 1) * this.passengerSpacing;

        this._queue.forEach((passenger, index) => {
            const x = index * this.passengerSpacing - totalWidth / 2;
            passenger.node.setPosition(new Vec3(x, 0, 0));
        });
    }

    private destroyPassengers(passengers: Passenger[]): void {
        passengers.forEach((passenger) => passenger.node.destroy());
    }
}
