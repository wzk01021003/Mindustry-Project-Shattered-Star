package mindustry.core;

import arc.math.*;
import mindustry.*;
import mindustry.game.*;
import mindustry.gen.*;

import static mindustry.Vars.*;

/**
 * 多层地图的共享定义。
 *
 * <p>世界在物理上是一张 {@code (width * count) x height} 的拼接图：
 * 左半是地表层，右半是地下层。这样渲染、寻路、存档、实体索引
 * 都不需要感知「层」的存在——层只是坐标区间。</p>
 *
 * <p>未启用多层的地图（宽度不能被 {@link #count} 整除，或规则未开启）
 * 所有判定都退化为单层，对原版行为零影响。</p>
 */
public class Layers{
    public static final int surface = 0;
    public static final int underground = 1;
    public static final int count = 2;

    /** 当前活动层（玩家所在层），每帧由 {@link #updateActive()} 刷新。 */
    public static int active = surface;

    /** 热路径快速开关：多层关闭时始终为 false，实体更新直接放行。 */
    private static boolean layerMode, frozen;
    private static float sampleTimer;
    private static LayerEconomy[] economies;

    private Layers(){}

    /** 当前世界是否启用了多层。 */
    public static boolean enabled(){
        return layerMode;
    }

    /** 冻结功能是否生效（多层开启且规则要求冻结）。 */
    public static boolean freezing(){
        return frozen;
    }

    /** 单层宽度（格）。未启用多层时就是整张地图宽度。 */
    public static int width(){
        return enabled() ? Math.max(1, world.width() / count) : world.width();
    }

    public static int height(){
        return world.height();
    }

    /** 由世界坐标 x 判断所属层。 */
    public static int of(int worldX){
        if(!enabled()) return surface;
        return Mathf.clamp(worldX / width(), 0, count - 1);
    }

    public static int ofWorld(float worldX){
        return of(World.toTile(worldX));
    }

    /** 单层内坐标 -> 世界坐标。 */
    public static int toWorldX(int localX, int layer){
        return localX + layer * width();
    }

    /** 世界坐标 -> 所属层内的坐标。 */
    public static int toLocalX(int worldX){
        return worldX - of(worldX) * width();
    }

    public static int toLocalX(int worldX, int layer){
        return worldX - layer * width();
    }

    /** 该世界 x 坐标是否参与逻辑更新。 */
    public static boolean updatingX(int worldX){
        if(!frozen) return true;
        return of(worldX) == active;
    }

    public static boolean updatingWorld(float worldX){
        return !frozen || of(World.toTile(worldX)) == active;
    }

    /** 该层是否参与逻辑更新。 */
    public static boolean updatingLayer(int layer){
        if(!frozen) return true;
        return layer == active;
    }

    /** 每帧刷新活动层。编辑器/观战用相机中心。 */
    public static void updateActive(){
        if(!enabled()) return;

        int next = active;

        if(player != null && player.isAdded()){
            next = Mathf.clamp(World.toTile(player.x) / width(), 0, count - 1);
        }else if(!headless && arc.Core.camera != null){
            next = Mathf.clamp(World.toTile(arc.Core.camera.position.x) / width(), 0, count - 1);
        }

        active = next;
    }

    /** 多层开关存全局设置：地图文件里的规则会覆盖 state.rules，不能作为唯一依据。 */
    public static final String settingKey = "ss-multilayer";

    /** 玩家是否要求启用多层（全局设置，跨地图保持）。 */
    public static boolean multilayerPref(){
        return arc.Core.settings != null && arc.Core.settings.getBool(settingKey, false);
    }

    public static void setMultilayerPref(boolean value){
        if(arc.Core.settings != null) arc.Core.settings.put(settingKey, value);
    }

    /** 重算快速开关。地图加载/规则变更后调用。 */
    public static void refresh(){
        boolean want = multilayerPref() || (state != null && state.rules != null && state.rules.multiLayer);
        layerMode = want && world != null && world.layersExpanded()
            && world.width() > 0 && world.width() % count == 0;
        frozen = layerMode && state.rules.freezeInactiveLayers;
    }

    /** 每帧调用：刷新开关、活动层、采样与冻结层产出。 */
    public static void update(float delta){
        refresh();

        if(!layerMode) return;

        updateActive();

        if(state.isGame()){
            sampleTimer += delta;
            if(sampleTimer >= 1f){
                //活动层用真实数据推进窗口
                economy(active).sample();

                //冻结层不跑模拟，按冻结前的平均速率直接补进核心
                for(int i = 0; i < count; i++){
                    if(i != active) economy(i).produce(i, 1f);
                }

                sampleTimer -= 1f;
            }
        }
    }

    public static LayerEconomy economy(int layer){
        if(economies == null) economies = new LayerEconomy[count];
        if(economies[layer] == null) economies[layer] = new LayerEconomy();
        return economies[layer];
    }

    /** 地图重新加载时清空结算数据，避免把上一张图的经济带到新图。 */
    public static void reset(){
        economies = null;
        active = surface;
        sampleTimer = 0f;
        refresh();
    }

    public static String name(int layer){
        return layer == underground ? "@layer.underground" : "@layer.surface";
    }
}
