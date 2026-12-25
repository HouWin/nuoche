import { Enum, Vec2, _decorator } from 'cc';
import { GameColor } from './GameEnums';

const { ccclass, property } = _decorator;

/**
 * route 中的 Vec2 始终使用地图节点本地坐标。
 * 车辆节点以地图节点为父节点时，路线点对应 position=(x, y, 0)；
 * 父节点不同时，必须先转换到车辆父节点的本地坐标，route 数据本身仍保持地图本地坐标。
 */
@ccclass('VehicleLevelData')
export class VehicleLevelData {
    @property
    public id = 'car-1';

    @property({ type: Enum(GameColor) })
    public color = GameColor.Red;

    @property
    public capacity = 4;

    @property({
        type: [Vec2],
        tooltip: '地图节点本地坐标，按行驶顺序配置',
    })
    public route: Vec2[] = [];
}

@ccclass('PassengerLevelData')
export class PassengerLevelData {
    @property({ type: Enum(GameColor) })
    public color = GameColor.Red;
}

/**
 * 可在 Inspector 中编辑的关卡数据；只描述配置，不承载关卡运行逻辑。
 */
@ccclass('LevelConfig')
export class LevelConfig {
    @property
    public levelId = 1;

    @property
    public boardRows = 6;

    @property
    public boardColumns = 6;

    @property
    public parkingSlotCount = 4;

    @property({
        type: [Vec2],
        tooltip: '停车位中心点，使用地图节点本地坐标，数量须与停车位数量一致',
    })
    public parkingSlotPositions: Vec2[] = [];

    @property({ type: [VehicleLevelData] })
    public vehicles: VehicleLevelData[] = [];

    @property({ type: [PassengerLevelData], tooltip: '数组顺序即乘客队列顺序' })
    public passengerQueue: PassengerLevelData[] = [];
}
