import { Color, Component, Enum, Node, Sprite, Vec2, Vec3, _decorator, tween, Tween } from 'cc';
import { GameColor, VehicleState } from './GameEnums';
import type { VehicleLevelData } from './LevelConfig';

const { ccclass, property } = _decorator;

export type CarSelectedHandler = (car: Car) => void;
export type CarDestroyedHandler = (car: Car) => void;
export type CarMovementCompletedHandler = (car: Car) => void;
export type CarMovementCancelledHandler = (car: Car) => void;

/**
 * 单辆车的状态、点击输入与路线动画；行程调度由 CarManager 负责。
 */
@ccclass('Car')
export class Car extends Component {
    @property
    public vehicleId = '';

    @property({ type: Enum(GameColor) })
    public color = GameColor.Red;

    @property
    public capacity = 4;

    private _passengerCount = 0;
    private _state = VehicleState.Idle;
    private _route: Vec2[] = [];
    private _mapNode: Node | null = null;
    private _initialized = false;
    private _activeTween: Tween<Node> | null = null;
    private _onSelected: CarSelectedHandler | null = null;
    private _onDestroyed: CarDestroyedHandler | null = null;
    private _onMovementCompleted: CarMovementCompletedHandler | null = null;
    private _onMovementCancelled: CarMovementCancelledHandler | null = null;

    public get passengerCount(): number {
        return this._passengerCount;
    }

    public get currentPassengerCount(): number {
        return this._passengerCount;
    }

    public get remainingCapacity(): number {
        return Math.max(0, this.capacity - this._passengerCount);
    }

    public get state(): VehicleState {
        return this._state;
    }

    public tryAddPassenger(passengerColor: GameColor): boolean {
        if (
            this._state !== VehicleState.Parked
            || passengerColor !== this.color
            || this.remainingCapacity <= 0
        ) {
            return false;
        }

        this._passengerCount += 1;
        return true;
    }

    protected onEnable(): void {
        this.node.on(Node.EventType.TOUCH_END, this.handleTouchEnd, this);
    }

    protected onDisable(): void {
        this.node.off(Node.EventType.TOUCH_END, this.handleTouchEnd, this);
        this.cancelMovement();
    }

    protected onDestroy(): void {
        this.node.off(Node.EventType.TOUCH_END, this.handleTouchEnd, this);
        this.cancelMovement();

        const onDestroyed = this._onDestroyed;
        this._onDestroyed = null;
        this._onSelected = null;
        onDestroyed?.(this);
    }

    public initialize(
        data: VehicleLevelData,
        mapNode: Node,
        onSelected: CarSelectedHandler,
        onDestroyed: CarDestroyedHandler,
    ): boolean {
        if (this._initialized) {
            console.error('[Car] 车辆组件不能重复初始化。');
            return false;
        }

        if (!this.node.parent) {
            console.error('[Car] 车辆节点必须先挂到场景节点下再初始化。');
            return false;
        }

        if (typeof data.id !== 'string' || data.id.trim().length === 0) {
            console.error('[Car] 车辆 ID 不能为空。');
            return false;
        }

        if (!Number.isInteger(data.capacity) || data.capacity <= 0) {
            console.error(`[Car] 车辆 "${data.id}" 的座位容量必须是正整数。`);
            return false;
        }

        if (
            !Array.isArray(data.route)
            || data.route.length < 2
            || data.route.some(
                (point) => !point || !Number.isFinite(point.x) || !Number.isFinite(point.y),
            )
        ) {
            console.error(`[Car] 车辆 "${data.id}" 的路线配置无效。`);
            return false;
        }

        const sprite = this.node.getComponent(Sprite);
        if (!sprite) {
            console.error(`[Car] 车辆 "${data.id}" 的节点缺少 Sprite 组件。`);
            return false;
        }

        const spriteColor = this.getColorTint(data.color);
        if (!spriteColor) {
            console.error(`[Car] 车辆 "${data.id}" 的颜色配置无效。`);
            return false;
        }

        this.vehicleId = data.id;
        this.color = data.color;
        this.capacity = data.capacity;
        this._passengerCount = 0;
        this._state = VehicleState.Idle;
        this._route = data.route.map((point) => point.clone());
        this._mapNode = mapNode;
        this._onSelected = onSelected;
        this._onDestroyed = onDestroyed;
        sprite.color = spriteColor;
        this.node.setPosition(this.mapLocalPointToParent(this._route[0]));
        this._initialized = true;
        return true;
    }

    public moveToParking(
        parkingPosition: Vec2,
        totalDuration: number,
        onCompleted: CarMovementCompletedHandler,
        onCancelled: CarMovementCancelledHandler,
    ): boolean {
        if (!this._initialized || this._state !== VehicleState.Idle || this._activeTween) {
            return false;
        }

        if (!Number.isFinite(totalDuration) || totalDuration <= 0) {
            console.error(`[Car] 车辆 "${this.vehicleId}" 的移动时长必须大于 0。`);
            return false;
        }

        const mapLocalDestinations = this._route.slice(1);
        mapLocalDestinations.push(parkingPosition.clone());
        const durationPerSegment = totalDuration / mapLocalDestinations.length;

        this._state = VehicleState.Moving;
        this._onMovementCompleted = onCompleted;
        this._onMovementCancelled = onCancelled;

        let movement = tween(this.node);
        mapLocalDestinations.forEach((position) => {
            movement = movement.to(durationPerSegment, {
                position: this.mapLocalPointToParent(position),
            });
        });

        this._activeTween = movement
            .call(() => this.handleMovementCompleted())
            .start();
        return true;
    }

    public markParked(): boolean {
        if (this._state !== VehicleState.Moving || this._activeTween) {
            return false;
        }

        this._state = VehicleState.Parked;
        return true;
    }

    public beginDeparture(): boolean {
        if (this._state !== VehicleState.Parked) {
            return false;
        }

        this._state = VehicleState.Departing;
        return true;
    }

    public cancelDeparture(): boolean {
        if (this._state !== VehicleState.Departing) {
            return false;
        }

        this._state = VehicleState.Parked;
        return true;
    }

    public finishDeparture(): boolean {
        if (this._state !== VehicleState.Departing) {
            return false;
        }

        this._state = VehicleState.Finished;
        this.node.active = false;
        return true;
    }

    public cancelMovement(): void {
        if (this._state !== VehicleState.Moving) {
            return;
        }

        this._activeTween?.stop();
        this._activeTween = null;
        this._state = VehicleState.Idle;

        if (this._mapNode && this._route.length > 0 && this.node.parent) {
            this.node.setPosition(this.mapLocalPointToParent(this._route[0]));
        }

        const onCancelled = this._onMovementCancelled;
        this._onMovementCompleted = null;
        this._onMovementCancelled = null;
        onCancelled?.(this);
    }

    public dispose(): void {
        this.cancelMovement();
        this.node.off(Node.EventType.TOUCH_END, this.handleTouchEnd, this);
        this._onSelected = null;
        this._onDestroyed = null;
        this._onMovementCompleted = null;
        this._onMovementCancelled = null;
    }

    private handleTouchEnd(): void {
        if (this._initialized && this._state === VehicleState.Idle) {
            this._onSelected?.(this);
        }
    }

    private handleMovementCompleted(): void {
        this._activeTween = null;
        const onCompleted = this._onMovementCompleted;
        this._onMovementCompleted = null;
        this._onMovementCancelled = null;
        onCompleted?.(this);
    }

    private mapLocalPointToParent(position: Vec2): Vec3 {
        const mapNode = this._mapNode;
        const parent = this.node.parent;
        if (!mapNode || !parent) {
            return new Vec3(position.x, position.y, 0);
        }

        const mapLocalPosition = new Vec3(position.x, position.y, 0);
        const worldPosition = Vec3.transformMat4(
            new Vec3(),
            mapLocalPosition,
            mapNode.worldMatrix,
        );
        return parent.inverseTransformPoint(new Vec3(), worldPosition);
    }

    private getColorTint(color: GameColor): Color | null {
        switch (color) {
            case GameColor.Red:
                return new Color(235, 64, 70, 255);
            case GameColor.Blue:
                return new Color(60, 125, 230, 255);
            case GameColor.Yellow:
                return new Color(250, 205, 55, 255);
            case GameColor.Green:
                return new Color(65, 180, 100, 255);
            case GameColor.Purple:
                return new Color(155, 90, 205, 255);
            case GameColor.Orange:
                return new Color(245, 145, 50, 255);
            default:
                return null;
        }
    }
}
