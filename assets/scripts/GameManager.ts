import { _decorator, Component } from 'cc';
import { GameEvents, GameEventType } from './GameEvents';
import { GameColor, GameState } from './GameEnums';
import { LevelConfig } from './LevelConfig';

const { ccclass, property } = _decorator;

/**
 * 管理单局游戏的生命周期状态，不负责棋盘规则或界面渲染。
 */
@ccclass('GameManager')
export class GameManager extends Component {
    @property({ type: LevelConfig, tooltip: '当前关卡的静态配置' })
    public levelConfig: LevelConfig = new LevelConfig();

    private _state = GameState.Loading;

    public get state(): GameState {
        return this._state;
    }

    protected start(): void {
        if (!this.validateLevelConfig()) {
            return;
        }

        this.changeState(GameState.Ready);
        GameEvents.emit(GameEventType.LevelReady, {
            levelId: this.levelConfig.levelId,
            levelConfig: this.levelConfig,
        });
    }

    public startGame(): boolean {
        if (this._state !== GameState.Ready) {
            return false;
        }

        this.changeState(GameState.Playing);
        GameEvents.emit(GameEventType.GameStarted, {
            levelId: this.levelConfig.levelId,
        });
        return true;
    }

    public pauseGame(): boolean {
        if (this._state !== GameState.Playing) {
            return false;
        }

        this.changeState(GameState.Paused);
        return true;
    }

    public resumeGame(): boolean {
        if (this._state !== GameState.Paused) {
            return false;
        }

        this.changeState(GameState.Playing);
        return true;
    }

    /**
     * 由规则系统在判定胜负后调用；本管理器不自行判断关卡结果。
     */
    public endGame(isWon: boolean): boolean {
        if (this._state !== GameState.Playing) {
            return false;
        }

        const result = isWon ? GameState.Won : GameState.Lost;
        this.changeState(result);
        GameEvents.emit(GameEventType.GameEnded, {
            levelId: this.levelConfig.levelId,
            result,
        });
        return true;
    }

    private changeState(nextState: GameState): void {
        if (this._state === nextState) {
            return;
        }

        const previousState = this._state;
        this._state = nextState;
        GameEvents.emit(GameEventType.StateChanged, {
            previousState,
            currentState: nextState,
        });
    }

    private validateLevelConfig(): boolean {
        if (!this.levelConfig) {
            console.error('[GameManager] 请在 Inspector 中配置关卡数据。');
            return false;
        }

        let isValid = true;
        const config = this.levelConfig;

        if (!Number.isInteger(config.levelId) || config.levelId <= 0) {
            console.error('[GameManager] 关卡编号必须是正整数。');
            isValid = false;
        }

        if (!Number.isInteger(config.boardRows) || config.boardRows <= 0) {
            console.error('[GameManager] 棋盘行数必须是正整数。');
            isValid = false;
        }

        if (!Number.isInteger(config.boardColumns) || config.boardColumns <= 0) {
            console.error('[GameManager] 棋盘列数必须是正整数。');
            isValid = false;
        }

        if (!Number.isInteger(config.parkingSlotCount) || config.parkingSlotCount <= 0) {
            console.error('[GameManager] 停车位数量必须是正整数。');
            isValid = false;
        }

        if (!Array.isArray(config.parkingSlotPositions)) {
            console.error('[GameManager] 停车位坐标必须是数组。');
            isValid = false;
        } else {
            if (config.parkingSlotPositions.length !== config.parkingSlotCount) {
                console.error('[GameManager] 停车位坐标数量必须与停车位数量一致。');
                isValid = false;
            }

            config.parkingSlotPositions.forEach((position, index) => {
                if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.y)) {
                    console.error(`[GameManager] 第 ${index + 1} 个停车位坐标无效。`);
                    isValid = false;
                }
            });
        }

        if (!Array.isArray(config.vehicles)) {
            console.error('[GameManager] 车辆配置必须是数组。');
            isValid = false;
        } else {
            const vehicleIds = new Set<string>();

            config.vehicles.forEach((vehicle, index) => {
                if (!vehicle) {
                    console.error(`[GameManager] 第 ${index + 1} 个车辆配置无效。`);
                    isValid = false;
                    return;
                }

                if (typeof vehicle.id !== 'string' || vehicle.id.trim().length === 0) {
                    console.error(`[GameManager] 第 ${index + 1} 个车辆配置缺少有效 ID。`);
                    isValid = false;
                } else if (vehicleIds.has(vehicle.id)) {
                    console.error(`[GameManager] 车辆 ID "${vehicle.id}" 重复。`);
                    isValid = false;
                } else {
                    vehicleIds.add(vehicle.id);
                }

                if (!Number.isInteger(vehicle.capacity) || vehicle.capacity <= 0) {
                    console.error(`[GameManager] 车辆 "${vehicle.id}" 的座位容量必须是正整数。`);
                    isValid = false;
                }

                if (!this.isValidColor(vehicle.color)) {
                    console.error(`[GameManager] 第 ${index + 1} 个车辆配置的颜色无效。`);
                    isValid = false;
                }

                if (!Array.isArray(vehicle.route)) {
                    console.error(`[GameManager] 第 ${index + 1} 个车辆配置的路线必须是数组。`);
                    isValid = false;
                    return;
                }

                if (vehicle.route.length < 2) {
                    console.error(`[GameManager] 车辆 "${vehicle.id}" 的路线至少需要两个点。`);
                    isValid = false;
                }

                vehicle.route.forEach((point, pointIndex) => {
                    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) {
                        console.error(
                            `[GameManager] 第 ${index + 1} 个车辆配置的第 ${pointIndex + 1} 个路线点无效。`,
                        );
                        isValid = false;
                    }
                });
            });
        }

        if (!Array.isArray(config.passengerQueue)) {
            console.error('[GameManager] 乘客队列必须是数组。');
            isValid = false;
        } else {
            config.passengerQueue.forEach((passenger, index) => {
                if (!passenger || !this.isValidColor(passenger.color)) {
                    console.error(`[GameManager] 乘客队列第 ${index + 1} 项的颜色无效。`);
                    isValid = false;
                }
            });
        }

        return isValid;
    }

    private isValidColor(color: number): boolean {
        return color === GameColor.Red
            || color === GameColor.Blue
            || color === GameColor.Yellow
            || color === GameColor.Green
            || color === GameColor.Purple
            || color === GameColor.Orange;
    }
}
