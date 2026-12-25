import { Color, Component, Sprite, _decorator } from 'cc';
import { GameColor } from './GameEnums';
import type { PassengerLevelData } from './LevelConfig';

const { ccclass, property } = _decorator;

export enum PassengerState {
    Waiting = 0,
    Boarded = 1,
}

/**
 * 单个乘客的颜色显示与队列状态。
 */
@ccclass('Passenger')
export class Passenger extends Component {
    @property({ type: Sprite, tooltip: '用于显示乘客颜色的色块 Sprite' })
    public colorBlock: Sprite | null = null;

    private _color = GameColor.Red;
    private _state = PassengerState.Waiting;
    private _initialized = false;

    public get color(): GameColor {
        return this._color;
    }

    public get state(): PassengerState {
        return this._state;
    }

    public get isWaiting(): boolean {
        return this._initialized && this._state === PassengerState.Waiting;
    }

    public initialize(data: PassengerLevelData): boolean {
        if (!data) {
            console.error('[Passenger] 乘客配置不能为空。');
            return false;
        }

        const display = this.colorBlock ?? this.node.getComponent(Sprite);
        if (!display) {
            console.error('[Passenger] 请绑定颜色 Sprite，或在乘客节点上添加 Sprite 组件。');
            return false;
        }

        const tint = this.getColorTint(data.color);
        if (!tint) {
            console.error('[Passenger] 乘客颜色配置无效。');
            return false;
        }

        this.colorBlock = display;
        this._color = data.color;
        this._state = PassengerState.Waiting;
        this._initialized = true;
        display.color = tint;
        this.node.active = true;
        return true;
    }

    public markBoarded(): boolean {
        if (!this.isWaiting) {
            return false;
        }

        this._state = PassengerState.Boarded;
        this.node.active = false;
        return true;
    }

    public resetToWaiting(): boolean {
        if (!this._initialized) {
            return false;
        }

        this._state = PassengerState.Waiting;
        this.node.active = true;
        return true;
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
