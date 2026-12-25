import { EventTarget } from 'cc';
import { GameState } from './GameEnums';
import type { LevelConfig } from './LevelConfig';

export enum GameEventType {
    StateChanged = 'game:state-changed',
    LevelReady = 'game:level-ready',
    GameStarted = 'game:started',
    GameEnded = 'game:ended',
    VehicleParked = 'vehicle:parked',
    // 车位无空闲时的状态通知，不代表游戏失败。
    ParkingFull = 'parking:full',
}

export interface GameEventPayloadMap {
    [GameEventType.StateChanged]: {
        previousState: GameState;
        currentState: GameState;
    };
    [GameEventType.LevelReady]: {
        levelId: number;
        levelConfig: LevelConfig;
    };
    [GameEventType.GameStarted]: {
        levelId: number;
    };
    [GameEventType.GameEnded]: {
        levelId: number;
        result: GameState.Won | GameState.Lost;
    };
    [GameEventType.VehicleParked]: {
        vehicleId: string;
        parkingSlotIndex: number;
    };
    [GameEventType.ParkingFull]: {
        vehicleId: string;
        allSlotsOccupied: boolean;
    };
}

/**
 * 逻辑层与表现层之间的轻量事件总线，界面组件可订阅而不依赖管理器实现。
 */
export class GameEvents {
    private static readonly eventTarget = new EventTarget();

    public static on<T extends GameEventType>(
        event: T,
        callback: (payload: GameEventPayloadMap[T]) => void,
        target?: object,
    ): void {
        this.eventTarget.on(event, callback, target);
    }

    public static off<T extends GameEventType>(
        event: T,
        callback: (payload: GameEventPayloadMap[T]) => void,
        target?: object,
    ): void {
        this.eventTarget.off(event, callback, target);
    }

    public static offAll(target: object): void {
        this.eventTarget.targetOff(target);
    }

    public static emit<T extends GameEventType>(
        event: T,
        payload: GameEventPayloadMap[T],
    ): void {
        this.eventTarget.emit(event, payload);
    }
}
