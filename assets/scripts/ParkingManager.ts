import { Component, Vec2, _decorator } from 'cc';

const { ccclass } = _decorator;

type ParkingSlotStatus = 'free' | 'reserved' | 'occupied';

interface ParkingSlotState {
    index: number;
    position: Vec2;
    status: ParkingSlotStatus;
    vehicleId: string | null;
    reservationToken: number | null;
}

export interface ParkingReservation {
    readonly slotIndex: number;
    readonly vehicleId: string;
    readonly position: Vec2;
    readonly token: number;
}

/**
 * 统一管理停车位。移动中的车辆会先预约车位，完成移动后再提交为占用。
 */
@ccclass('ParkingManager')
export class ParkingManager extends Component {
    private _slots: ParkingSlotState[] = [];
    private _initialized = false;
    private _nextReservationToken = 1;

    public get availableSlotCount(): number {
        return this._slots.filter((slot) => slot.status === 'free').length;
    }

    public get hasAvailableSlot(): boolean {
        return this._slots.some((slot) => slot.status === 'free');
    }

    /**
     * 仅当所有车位都已实际占用时为 true；reserved 不计为 occupied。
     */
    public get isFull(): boolean {
        return this._slots.length > 0 && this._slots.every((slot) => slot.status === 'occupied');
    }

    public initialize(slotCount: number, positions: readonly Vec2[]): boolean {
        if (this._initialized) {
            console.error('[ParkingManager] 停车位已经初始化，不能重复初始化。');
            return false;
        }

        if (!Number.isInteger(slotCount) || slotCount <= 0) {
            console.error('[ParkingManager] 停车位数量必须是正整数。');
            return false;
        }

        if (!Array.isArray(positions) || positions.length !== slotCount) {
            console.error('[ParkingManager] 停车位坐标数量必须与停车位数量一致。');
            return false;
        }

        for (let index = 0; index < positions.length; index += 1) {
            const position = positions[index];
            if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.y)) {
                console.error(`[ParkingManager] 第 ${index + 1} 个停车位坐标无效。`);
                return false;
            }
        }

        this._slots = positions.map((position, index) => ({
            index,
            position: position.clone(),
            status: 'free' as const,
            vehicleId: null,
            reservationToken: null,
        }));
        this._initialized = true;
        return true;
    }

    public reserveFreeSlot(vehicleId: string): ParkingReservation | null {
        if (!this._initialized) {
            console.error('[ParkingManager] 请先初始化停车位。');
            return null;
        }

        if (this._slots.some((slot) => slot.vehicleId === vehicleId)) {
            console.error(`[ParkingManager] 车辆 "${vehicleId}" 已经持有停车位。`);
            return null;
        }

        const slot = this._slots.find((candidate) => candidate.status === 'free');
        if (!slot) {
            return null;
        }

        const token = this._nextReservationToken;
        this._nextReservationToken += 1;
        slot.status = 'reserved';
        slot.vehicleId = vehicleId;
        slot.reservationToken = token;

        return {
            slotIndex: slot.index,
            vehicleId,
            position: slot.position.clone(),
            token,
        };
    }

    public occupyReservation(reservation: ParkingReservation): boolean {
        const slot = this.getSlotForReservation(reservation);
        if (!slot) {
            return false;
        }

        slot.status = 'occupied';
        slot.reservationToken = null;
        return true;
    }

    public releaseReservation(reservation: ParkingReservation): boolean {
        const slot = this.getSlotForReservation(reservation);
        if (!slot) {
            return false;
        }

        this.clearSlot(slot);
        return true;
    }

    public releaseOccupiedSlot(vehicleId: string): boolean {
        const slot = this._slots.find(
            (candidate) => candidate.status === 'occupied' && candidate.vehicleId === vehicleId,
        );
        if (!slot) {
            return false;
        }

        this.clearSlot(slot);
        return true;
    }

    public reset(): void {
        this._slots = [];
        this._initialized = false;
        this._nextReservationToken = 1;
    }

    protected onDestroy(): void {
        this.reset();
    }

    private getSlotForReservation(reservation: ParkingReservation): ParkingSlotState | null {
        const slot = this._slots[reservation.slotIndex];
        if (
            !slot
            || slot.status !== 'reserved'
            || slot.vehicleId !== reservation.vehicleId
            || slot.reservationToken !== reservation.token
        ) {
            return null;
        }

        return slot;
    }

    private clearSlot(slot: ParkingSlotState): void {
        slot.status = 'free';
        slot.vehicleId = null;
        slot.reservationToken = null;
    }
}
