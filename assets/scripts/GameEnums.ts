/**
 * 游戏运行状态，由 GameManager 统一维护。
 */
export enum GameState {
    Loading = 0,
    Ready = 1,
    Playing = 2,
    Paused = 3,
    Won = 4,
    Lost = 5,
}

/**
 * 车辆与乘客使用的匹配颜色。
 */
export enum GameColor {
    Red = 0,
    Blue = 1,
    Yellow = 2,
    Green = 3,
    Purple = 4,
    Orange = 5,
}

/**
 * 车辆在棋盘上的摆放方向。
 */
export enum VehicleOrientation {
    Horizontal = 0,
    Vertical = 1,
}

/**
 * 车辆基础状态；具体状态流转由后续车辆系统负责。
 */
export enum VehicleState {
    Idle = 0,
    Moving = 1,
    Parked = 2,
    Departing = 3,
    Finished = 4,
}
