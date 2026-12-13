package mindustry.entities.bullet;

import arc.math.*;
import mindustry.content.*;
import mindustry.entities.*;
import mindustry.gen.*;
import mindustry.graphics.*;

public class LightningBulletType extends BulletType{
    /** Wander angle when no enemy is found. 0 = perfectly straight. */
    public float lightningSpread = 20f;
    /** Whether the bolt jumps towards nearby enemies. false = travels in a straight line. */
    public boolean lightningSeek = true;
    /** Perpendicular zig-zag amplitude for straight bolts. Endpoint stays on the beam axis. */
    public float lightningWiggle = 3f;
    /** Number of bolts spawned per shot. 1 = single bolt (default behavior). */
    public int lightningCount = 1;
    /** Angle gap in degrees between adjacent bolts when lightningCount > 1. */
    public float lightningCountSpread = 14f;

    public LightningBulletType(){
        damage = 1f;
        speed = 0f;
        lifetime = 1;
        despawnEffect = Fx.none;
        hitEffect = Fx.hitLancer;
        keepVelocity = false;
        hittable = false;
        //for stats
        status = StatusEffects.shocked;
        lightningLength = 25;
        lightningLengthRand = 0;
        lightningColor = Pal.lancerLaser;
    }

    @Override
    protected float calculateRange(){
        return (lightningLength + lightningLengthRand/2f) * 6f;
    }

    @Override
    public float estimateDPS(){
        return super.estimateDPS() * Math.max(lightningLength / 10f, 1) * Math.max(lightningCount, 1);
    }

    @Override
    public void init(Bullet b){
        super.init(b);

        int count = Math.max(lightningCount, 1);
        for(int i = 0; i < count; i++){
            //symmetric fan around the bore: 3 bolts -> -spread, 0, +spread
            float offset = count == 1 ? 0f : (i - (count - 1) / 2f) * lightningCountSpread;
            Lightning.create(b, lightningColor, damage, b.x, b.y, b.rotation() + offset, lightningLength + Mathf.random(lightningLengthRand), lightningSpread, lightningSeek, lightningWiggle);
        }
    }
}
