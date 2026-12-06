package mindustry.entities.bullet;

import arc.math.*;
import mindustry.*;
import mindustry.content.*;
import mindustry.entities.*;
import mindustry.gen.*;

public class EmpBulletType extends BasicBulletType{
    public float radius = 100f;
    public float timeIncrease = 2.5f, timeDuration = 60f * 10f;
    public float powerDamageScl = 2f, powerSclDecrease = 0.2f;
    public Effect hitPowerEffect = Fx.hitEmpSpark, chainEffect = Fx.chainEmp, applyEffect = Fx.heal;
    public boolean hitUnits = true;
    public float unitDamageScl = 0.7f;

    /** 近炸引信半径，0 为关闭。 */
    public float fuseRadius = 0f;
    /** 出膛后多少帧内不触发引信，防止贴脸自爆。 */
    public float fuseDelay = 2f;
    /** 只在弹体前方这个半角内触发，180 为不限制方向。 */
    public float fuseCone = 90f;

    @Override
    public void update(Bullet b){
        super.update(b);

        if(fuseRadius <= 0f || b.time < fuseDelay || b.absorbed || !b.isAdded()) return;

        boolean[] triggered = {false};

        Units.nearbyEnemies(b.team, b.x, b.y, fuseRadius, u -> {
            if(!triggered[0] && u.hittable() && u.checkTarget(collidesAir, collidesGround)
                    && Angles.angleDist(b.rotation(), b.angleTo(u)) <= fuseCone){
                triggered[0] = true;
            }
        });

        if(triggered[0]){
            hit(b);
            b.remove();
        }
    }

    @Override
    public void hit(Bullet b, float x, float y, boolean createFrags){
        super.hit(b, x, y, createFrags);

        if(!b.absorbed){
            Vars.indexer.allBuildings(x, y, radius, other -> {
                if(other.team == b.team){
                    if(other.block.hasPower && other.block.canOverdrive && other.timeScale() < timeIncrease){
                        other.applyBoost(timeIncrease, timeDuration);
                        chainEffect.at(x, y, 0, hitColor, other);
                        applyEffect.at(other, other.block.size * 7f);
                    }

                    if(other.block.hasPower && other.damaged()){
                        other.heal(healPercent / 100f * other.maxHealth() + healAmount);
                        Fx.healBlockFull.at(other.x, other.y, other.block.size, hitColor, other.block);
                        applyEffect.at(other, other.block.size * 7f);
                    }
                }else if(other.power != null){
                    var absorber = Damage.findAbsorber(b.team, x, y, other.x, other.y);
                    if(absorber != null){
                        other = absorber;
                    }

                    if(other.power != null && other.power.graph.getLastPowerProduced() > 0f){
                        other.applySlowdown(powerSclDecrease, timeDuration);
                        other.damage(damage * powerDamageScl);
                        hitPowerEffect.at(other.x, other.y, b.angleTo(other), hitColor);
                        chainEffect.at(x, y, 0, hitColor, other);
                    }
                }
            });

            if(hitUnits){
                Units.nearbyEnemies(b.team, x, y, radius, other -> {
                    if(other.team != b.team && other.hittable()){
                        var absorber = Damage.findAbsorber(b.team, x, y, other.x, other.y);
                        if(absorber != null){
                            return;
                        }

                        hitPowerEffect.at(other.x, other.y, b.angleTo(other), hitColor);
                        chainEffect.at(x, y, 0, hitColor, other);
                        other.damage(damage * unitDamageScl);
                        if(Mathf.chance(statusChance)){
                            other.apply(status, statusDuration);
                        }
                    }
                });
            }
        }
    }
}
