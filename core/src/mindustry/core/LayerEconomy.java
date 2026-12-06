package mindustry.core;

import arc.math.*;
import mindustry.game.Teams.*;
import mindustry.gen.*;
import mindustry.type.*;
import mindustry.world.blocks.storage.CoreBlock.*;

import static mindustry.Vars.*;

/**
 * 单层经济统计：核心物品的平均输入速率（个/秒），以及冻结期间的离线结算。
 *
 * <p>统计口径与星图区块产出一致：只统计真正进入核心的物品，
 * 用 60 秒滑动窗口求平均。冻结层恢复时按该速率一次性补进核心，
 * 受核心容量限制，装不下的直接丢弃。</p>
 */
public class LayerEconomy{
    private static final int window = 60;

    /** 每秒平均输入，按物品 id 索引。 */
    public final float[] mean;
    /** 采样窗口内累计的核心收货量。 */
    private final int[] accum;
    private final WindowedMean[] windows;

    public LayerEconomy(){
        int size = content.items().size;
        mean = new float[size];
        accum = new int[size];
        windows = new WindowedMean[size];

        for(int i = 0; i < size; i++){
            windows[i] = new WindowedMean(window);
        }
    }

    /** 核心收到物品时调用。 */
    public void handleInput(Item item, int amount){
        if(item == null || amount <= 0) return;
        accum[item.id] += amount;
    }

    /** 每秒调用一次，推进滑动窗口。 */
    public void sample(){
        for(int i = 0; i < mean.length; i++){
            windows[i].add(accum[i]);
            mean[i] = windows[i].rawMean();
            accum[i] = 0;
        }
    }

    /** 冻结层持续产出：把 seconds 秒的量按平均值注入该层核心。 */
    public void produce(int layer, float seconds){
        if(seconds <= 0f || mean.length == 0) return;

        TeamData data = state.teams.get(state.rules.defaultTeam);
        if(data == null || data.cores.isEmpty()) return;

        int count = 0;
        for(CoreBuild core : data.cores){
            if(core.tile != null && Layers.of(core.tile.x) == layer) count++;
        }
        if(count == 0) return;

        float share = 1f / count;
        for(CoreBuild core : data.cores){
            if(core.tile == null || Layers.of(core.tile.x) != layer) continue;
            settleCore(core, seconds * share);
        }
    }

    private void settleCore(CoreBuild core, float seconds){
        for(int i = 0; i < mean.length; i++){
            float rate = mean[i];
            if(rate < 0.01f) continue;

            Item item = content.items().get(i);
            int max = core.getMaximumAccepted(item);
            int current = core.items.get(item);
            int add = Math.min((int)(rate * seconds), max - current);

            if(add > 0){
                core.items.add(item, add);
            }
        }
    }

    /** 该层 60 秒窗口内所有物品的总输入速率。 */
    public float total(){
        float sum = 0f;
        for(float value : mean) sum += value;
        return sum;
    }
}
