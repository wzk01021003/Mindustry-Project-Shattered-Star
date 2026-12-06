// =====================================================================
//  配方速查 / RecipeBook  v0.1
//  Mindustry v8 (build 160.x) JavaScript —— 碎星内置版
//  v15.0 起并入本体：不再作为模组加载，由 ClientLauncher 直接执行
//
//  目标：点材料 → 先看「怎么得到它」，再看「它能用来做什么」，
//        并且兼容原版方块、模组方块，以及一个方块带多套配方的机器
//        （如 DeepSpace 的 UniverseCore producer 体系）。
//
//  入口：接管游戏的内容信息面板（建筑 "?" / 物品详情），
//        材料图标原来就会打开物品信息，现在直接进配方页。
// =====================================================================

var RB = {};
RB.version = "0.10.3";
RB.built = false;
RB.recipes = [];
RB.produceIdx = {};
RB.useIdx = {};
RB.buildIdx = {};
RB.ammoIdx = {};
RB.hook = null;              // ContentInfoDialog 扩展实例
RB.vanillaContent = null;     // 最近一次显示的内容（索引建好后刷新用）
RB.vhist = [];               // 原版信息页的浏览历史（返回按钮用）
RB.dlg = null;
RB.hist = [];
RB.itemKeys = {};
RB.fieldCache = {};          // 反射字段缓存（避免反复抛异常）
RB.contentMap = null;        // rbKey -> 内容对象
RB.waitingPage = null;       // 索引没建好时等待刷新显示的页面
RB.scan = {blocks: [], pos: 0, drills: [], ores: [], active: false, started: 0, task: null};
RB.scrollY = 0;              // 页面滚动位置（展开节点后保持不动）
RB.scrollX = 0;
RB.paneRef = null;           // 当前 ScrollPane
RB.stats = null;             // 索引统计
try{ rbBoot("script loaded v" + RB.version); }catch(e){}

function rbLog(msg){
    try{ print("[RecipeBook] " + msg); }catch(e){}
}

function rbErr(msg, err){
    try{ rbLog(msg + (err == null ? "" : (" -> " + err))); }catch(e){}
}

// 启动诊断：写到手机存储，方便排查（应用没权限时忽略）
function rbBoot(msg){
    try{
        RB.boot = RB.boot || [];
        RB.boot.push("" + msg);
        var text = RB.boot.join("\n");
        try{
            var f2 = Core.settings.getDataDirectory().child("recipebook-boot.txt");
            f2.writeString(text);
        }catch(e2){}
    }catch(e){}
}

// ---------------------------------------------------------------- 基础工具

// 反射读字段（会向上找父类，私有字段也能读；Field 对象按 类#字段 缓存，避免反复抛异常）
function rbField(obj, name){
    if(obj == null) return null;
    var cacheKey = null;
    try{ cacheKey = obj.getClass().getName() + "#" + name; }catch(e){}
    var f = null;
    if(cacheKey != null && RB.fieldCache[cacheKey] !== undefined) f = RB.fieldCache[cacheKey];
    if(f == null){
        f = false;
        try{
            var c = obj.getClass();
            for(var guard = 0; c != null && guard < 16; guard++){
                try{ f = c.getDeclaredField(name); f.setAccessible(true); break; }catch(e){ f = false; }
                c = c.getSuperclass();
            }
        }catch(e){ f = false; }
        if(cacheKey != null) RB.fieldCache[cacheKey] = f;
    }
    if(f === false || f == null) return null;
    try{ return f.get(obj); }catch(e){}
    return null;
}

// Java 数组 -> JS 数组
function rbArr(v){
    var out = [];
    if(v == null) return out;
    try{
        var n = v.length;
        if(n == null){
            // arc 的 Seq（模组常用）：没有 length，但有 size/get
            var sz = v.size;
            if(sz != null && v.get != null){
                for(var k = 0; k < sz; k++) out.push(v.get(k));
            }
            return out;
        }
        for(var i = 0; i < n; i++) out.push(v[i]);
    }catch(e){}
    return out;
}

// arc Seq -> JS 数组
function rbSeq(seq){
    var out = [];
    if(seq == null) return out;
    try{
        var n = seq.size;
        for(var i = 0; i < n; i++) out.push(seq.get(i));
    }catch(e){}
    return out;
}

function rbName(content){
    if(content == null) return "?";
    try{
        if(content.localizedName != null && content.localizedName.length > 0) return "" + content.localizedName;
    }catch(e){}
    try{ return "" + content.name; }catch(e){}
    return "?";
}

function rbKey(content){
    if(content == null) return "?";
    var t = "o";
    try{
        if(content instanceof Item) t = "i";
        else if(content instanceof Liquid) t = "l";
        else if(content instanceof Block) t = "b";
    }catch(e){}
    var n = "";
    try{ n = content.name; }catch(e){}
    return t + ":" + n;
}

function rbSameContent(a, b){
    if(a == null || b == null) return false;
    try{
        if(a.name == b.name) return true;
    }catch(e){}
    return false;
}

function rbNum(v, def){
    try{
        var n = +v;
        if(isNaN(n)) return def;
        return n;
    }catch(e){}
    return def;
}

function rbAmt(v){
    var n = rbNum(v, 0);
    if(Math.abs(n - Math.round(n)) < 0.001) return "" + Math.round(n);
    return "" + (Math.round(n * 100) / 100);
}

function rbSecs(ticks){
    var t = rbNum(ticks, 0);
    if(t <= 0) return "";
    return (Math.round(t / 6) / 10) + "s";
}

function rbPower(p){
    var v = rbNum(p, 0);
    if(v <= 0) return "";
    return "" + (Math.round(v * 10) / 10);
}

// 物品/液体 包装
function rbItemStack(stack){
    try{
        if(stack == null || stack.item == null) return null;
        return {content: stack.item, amount: rbNum(stack.amount, 0), liquid: false};
    }catch(e){}
    return null;
}

function rbLiquidStack(stack){
    try{
        if(stack == null || stack.liquid == null) return null;
        return {content: stack.liquid, amount: rbNum(stack.amount, 0), liquid: true};
    }catch(e){}
    return null;
}

// ---------------------------------------------------------------- 数据收集

function rbInputsOf(b){
    var res = {items: [], liquids: [], power: 0};
    try{
        var cs = b.consumers;
        if(cs == null) return res;
        var arr = rbArr(cs);
        for(var i = 0; i < arr.length; i++){
            var c = arr[i];
            if(c == null) continue;
            var its = rbField(c, "items");
            var ia = rbArr(its);
            for(var j = 0; j < ia.length; j++){
                var st = rbItemStack(ia[j]);
                if(st != null) res.items.push(st);
            }
            // ConsumeItemFilter 这类没有显式物品表的消耗器（发电机烧一切可燃物）：
            // 遍历全部物品用过滤器试探，只用于展示“可用燃料”
            if(ia.length === 0){
                var filter = rbField(c, "filter");
                var cname = "";
                try{ cname = "" + c.getClass().getSimpleName(); }catch(e0){}
                if(filter != null && cname.indexOf("Item") >= 0){
                    try{
                        var allItems = Vars.content.items();
                        for(var fj = 0; fj < allItems.size && res.items.length < 16; fj++){
                            var fit = allItems.get(fj);
                            if(fit == null) continue;
                            try{
                                if(filter.get(fit)) res.items.push({content: fit, amount: 0, liquid: false, fuel: true});
                            }catch(e1){}
                        }
                    }catch(e2){}
                }
            }
            var lqs = rbField(c, "liquids");
            var la = rbArr(lqs);
            for(var k = 0; k < la.length; k++){
                var ls = rbLiquidStack(la[k]);
                if(ls != null){
                    // 原版液体消耗量是每 tick，显示成每秒
                    ls.amount = rbNum(ls.amount, 0) * 60;
                    ls.perSec = true;
                    res.liquids.push(ls);
                }
            }
            // 原版单个 ConsumeLiquid（分离机/解离机吃矿渣这种）
            var single = rbField(c, "liquid");
            if(single instanceof Liquid){
                var namt = rbNum(rbField(c, "amount"), 0) * 60;
                if(namt > 0) res.liquids.push({content: single, amount: namt, liquid: true, perSec: true});
            }
            var usage = rbField(c, "usage");
            if(usage != null) res.power += rbNum(usage, 0);
        }
    }catch(e){}
    return res;
}

function rbMakeRecipe(b, inputs, outputs, ticks, power, note, kind){
    var rec = {
        block: b,
        inputs: inputs == null ? [] : inputs,
        outputs: outputs == null ? [] : outputs,
        time: rbNum(ticks, 0),
        power: rbNum(power, 0),
        note: note == null ? "" : note,
        kind: kind == null ? "" : kind
    };
    if(rec.outputs.length == 0 && rec.note.length == 0) return null;
    return rec;
}

// 原版/常规方块
function rbVanillaRecipes(b){
    var out = [];
    var inputs = rbInputsOf(b);
    var allIn = inputs.items.concat(inputs.liquids);
    var power = inputs.power * 60;

    var outputs = [];
    var ticks = 0;
    var res = null;

    try{
        if(b instanceof GenericCrafter){
            ticks = b.craftTime;
            var oi = b.outputItems;
            if(oi != null){
                var a1 = rbArr(oi);
                for(var i = 0; i < a1.length; i++){ var s1 = rbItemStack(a1[i]); if(s1 != null) outputs.push(s1); }
            }else if(b.outputItem != null){
                var s2 = rbItemStack(b.outputItem);
                if(s2 != null) outputs.push(s2);
            }
            var ol = b.outputLiquids;
            if(ol != null){
                var a2 = rbArr(ol);
                for(var j = 0; j < a2.length; j++){
                    var l1 = rbLiquidStack(a2[j]);
                    if(l1 != null){ l1.amount = rbNum(l1.amount, 0) * 60; l1.perSec = true; outputs.push(l1); }
                }
            }else if(b.outputLiquid != null){
                var l2 = rbLiquidStack(b.outputLiquid);
                if(l2 != null){ l2.amount = rbNum(l2.amount, 0) * 60; l2.perSec = true; outputs.push(l2); }
            }
        }else if(b instanceof Separator){
            ticks = b.craftTime;
            var rs = rbArr(b.results);
            for(var k = 0; k < rs.length; k++){ var s3 = rbItemStack(rs[k]); if(s3 != null) outputs.push(s3); }
        }else if(b instanceof Drill){
            return out;
        }else if(b instanceof Pump || b instanceof SolidPump || b instanceof Fracker){
            res = rbField(b, "result");
            if(res instanceof Liquid){
                var pump = rbNum(rbField(b, "pumpAmount"), 0.2) * 60;
                outputs.push({content: res, amount: pump, liquid: true, perSec: true});
                ticks = 60;
            }
        }else{
            // 通用兜底：很多模组方块仍然直接挂 outputItems 之类的字段
            var goi = rbField(b, "outputItems");
            if(goi != null){
                var ga = rbArr(goi);
                for(var m = 0; m < ga.length; m++){ var s4 = rbItemStack(ga[m]); if(s4 != null) outputs.push(s4); }
            }else{
                var go1 = rbField(b, "outputItem");
                if(go1 instanceof Item) outputs.push({content: go1, amount: 1, liquid: false});
            }
            var gol = rbField(b, "outputLiquids");
            if(gol != null){
                var ga2 = rbArr(gol);
                for(var n = 0; n < ga2.length; n++){
                    var l3 = rbLiquidStack(ga2[n]);
                    if(l3 != null){ l3.amount = rbNum(l3.amount, 0) * 60; l3.perSec = true; outputs.push(l3); }
                }
            }else{
                var gol1 = rbField(b, "outputLiquid");
                if(gol1 instanceof Liquid) outputs.push({content: gol1, amount: 6, liquid: true, perSec: true});
            }
            var gres = rbField(b, "result");
            if(gres instanceof Item) outputs.push({content: gres, amount: 1, liquid: false});
            if(gres instanceof Liquid) outputs.push({content: gres, amount: 6, liquid: true, perSec: true});
            // 墙采机等用 output 字段的方块
            var gout = rbField(b, "output");
            if(gout instanceof Item) outputs.push({content: gout, amount: 1, liquid: false});
            var gct = rbField(b, "craftTime");
            if(gct != null) ticks = gct;
        }
    }catch(e){}

    var extraNote = "";
    try{
        if(b instanceof HeatCrafter){
            var hq = rbNum(b.heatRequirement, 0);
            if(hq > 0) extraNote = "需热量 " + hq;
        }
    }catch(e){}

    if(outputs.length > 0){
        var rec = rbMakeRecipe(b, allIn, outputs, ticks, power, extraNote, "craft");
        if(rec != null) out.push(rec);
    }
    return out;
}

// UniverseCore（DeepSpace 等模组）producer 体系：
// 一个方块可以挂多个 producer，每个 BaseProducers 就是一条配方（多配方关键）。
function rbUncClassName(o){
    try{ return "" + o.getClass().getName(); }catch(e){}
    return "";
}

function rbUncHas(o, part){
    return rbUncClassName(o).indexOf(part) >= 0;
}

// OrderedMap -> [{key, value}]
function rbUncMapEntries(map){
    var out = [];
    if(map == null) return out;
    try{
        // 注意：不能用 map.iterator()，Arc 的 MapIterator 不是 public 类，
        // Rhino 反射时会抛 IllegalAccessException。keys() 是 public 的。
        if(map.keys == null || map.get == null) return out;
        var ks = map.keys().toSeq();
        for(var i = 0; i < ks.size; i++){
            var k = ks.get(i);
            out.push({key: k, value: map.get(k)});
        }
    }catch(e){}
    return out;
}

// 读一个 BaseConsume；返回 {p: 电力/秒, e: 中子能/秒}
function rbUncReadConsume(c, inputs, optional){
    var out = {p: 0, e: 0};
    if(c == null) return out;
    try{
        if(rbUncHas(c, "ConsumeItem")){
            var its = [];
            try{ its = rbArr(c.getConsItems()); }catch(e){}
            for(var i = 0; i < its.length; i++){
                var st = rbItemStack(its[i]);
                if(st != null){ st.optional = !!optional; inputs.push(st); }
            }
            return out;
        }
        if(rbUncHas(c, "ConsumeLiquid")){
            var lqs = [];
            try{ lqs = rbArr(c.getConsLiquids()); }catch(e){}
            var portion = false;
            try{ portion = !!c.getPortion(); }catch(e){}
            for(var j = 0; j < lqs.length; j++){
                var ls = rbLiquidStack(lqs[j]);
                if(ls != null){ ls.perSec = !portion; ls.optional = !!optional; inputs.push(ls); }
            }
            return out;
        }
        if(rbUncHas(c, "ConsumeEnergy")){
            try{ out.e = rbNum(c.getUsage(), 0); }catch(e){}
            return out;
        }
        if(rbUncHas(c, "ConsumePower")){
            try{ out.p = rbNum(c.getUsage(), 0); }catch(e){}
            return out;
        }
        if(rbUncHas(c, "ConsumePayload")){
            var ps = [];
            try{ ps = rbArr(c.getPayloads()); }catch(e){}
            for(var k = 0; k < ps.length; k++){
                var st2 = null;
                try{ st2 = rbItemStack({item: ps[k].item, amount: ps[k].amount}); }catch(e){}
                if(st2 != null){ st2.optional = !!optional; inputs.push(st2); }
            }
            return out;
        }
    }catch(e){}
    return out;
}

// 读一个 BaseProduce，结果写进 rec（rec.outputs / rec.note）
function rbUncReadProduce(p, rec){
    if(p == null || rec == null) return;
    try{
        if(rbUncHas(p, "ProduceItems")){
            var its = [];
            try{ its = rbArr(p.getItems()); }catch(e){}
            var random = false;
            try{ random = !!p.getRandom(); }catch(e){}
            if(random){
                var total = 0;
                for(var i = 0; i < its.length; i++) total += rbNum(its[i].amount, 0);
                for(var j = 0; j < its.length; j++){
                    var st = rbItemStack(its[j]);
                    if(st != null){
                        st.chance = total > 0 ? (rbNum(its[j].amount, 0) / total) : 0;
                        rec.outputs.push(st);
                    }
                }
            }else{
                for(var k = 0; k < its.length; k++){
                    var st2 = rbItemStack(its[k]);
                    if(st2 != null) rec.outputs.push(st2);
                }
            }
            return;
        }
        if(rbUncHas(p, "ProduceLiquids")){
            var lqs = [];
            try{ lqs = rbArr(p.getLiquids()); }catch(e){}
            var portion = false;
            try{ portion = !!p.getPortion(); }catch(e){}
            for(var m = 0; m < lqs.length; m++){
                var ls = rbLiquidStack(lqs[m]);
                if(ls != null){ ls.perSec = !portion; rec.outputs.push(ls); }
            }
            return;
        }
        if(rbUncHas(p, "ProducePower")){
            try{ rec.powerOut += rbNum(p.getPowerProduction(), 0); }catch(e){}
            return;
        }
        if(rbUncHas(p, "ProduceEnergy")){
            try{ rec.energyOut += rbNum(p.getProduct(), 0); }catch(e){}
            return;
        }
        if(rbUncHas(p, "ProducePayload")){
            var ps = [];
            try{ ps = rbArr(p.getPayloads()); }catch(e){}
            for(var n = 0; n < ps.length; n++){
                var st3 = null;
                try{ st3 = rbItemStack({item: ps[n].item, amount: ps[n].amount}); }catch(e){}
                if(st3 != null) rec.outputs.push(st3);
            }
        }
        // ProduceMedium：DeepSpace 自己的 TMI 适配器也不处理，这里先不显示
    }catch(e){}
}

function rbUncRecipes(b){
    var producers = rbField(b, "producers");
    if(producers == null){
        try{ producers = b.getProducers(); }catch(e){ producers = null; }
    }
    if(producers == null) return null;

    var plist = rbSeq(producers);
    if(plist.length === 0) return null;

    // 可选输入组（助剂）：不是独立配方，要并进每条主配方
    var optionalCons = [];
    try{ optionalCons = rbSeq(b.getOptionalConsumers()); }catch(e){}
    var opEntries = [];
    try{ opEntries = rbUncMapEntries(b.getOptionalProducts()); }catch(e){}
    var opKeys = [];
    for(var oe = 0; oe < opEntries.length; oe++){
        try{ opKeys.push(opEntries[oe].key); }catch(e){}
    }
    var byproducts = null;
    try{ byproducts = b.getByproducts(); }catch(e){ byproducts = null; }
    var boosts = null;
    try{ boosts = b.getBoosts(); }catch(e){ boosts = null; }

    function isOpKey(c){
        for(var i = 0; i < opKeys.length; i++){
            try{
                if(opKeys[i] != null && c != null && opKeys[i].equals(c)) return true;
            }catch(e){}
        }
        return false;
    }

    var out = [];
    for(var i = 0; i < plist.length; i++){
        var bp = plist[i];
        if(bp == null) continue;

        var rec = {block: b, inputs: [], outputs: [], time: 0, power: 0, powerOut: 0, energyIn: 0, energyOut: 0, note: "", kind: "unc"};

        // 输入 + 时间
        var cons = null;
        try{ cons = bp.getCons(); }catch(e){}
        if(cons == null) cons = rbField(bp, "cons");
        if(cons != null){
            try{ rec.time = rbNum(cons.getCraftTime(), 0); }catch(e){ rec.time = rbNum(rbField(cons, "craftTime"), 0); }
            var clist = [];
            try{ clist = rbSeq(cons.all()); }catch(e){}
            if(clist.length === 0) clist = rbArr(rbField(cons, "cons"));
            for(var j = 0; j < clist.length; j++){
                var ci = rbUncReadConsume(clist[j], rec.inputs, false);
                rec.power += ci.p; rec.energyIn += ci.e;
            }
        }

        // 主产出
        var prods = [];
        try{ prods = rbSeq(bp.all()); }catch(e){}
        if(prods.length === 0) prods = rbArr(rbField(bp, "prod"));
        for(var p = 0; p < prods.length; p++){
            rbUncReadProduce(prods[p], rec);
        }

        // 副产物：属于同一条配方的额外产出
        if(byproducts != null && cons != null){
            var be = rbUncMapEntries(byproducts);
            for(var bi = 0; bi < be.length; bi++){
                var entry = be[bi];
                var same = false;
                try{ same = entry.key != null && entry.key.equals(cons); }catch(e){}
                if(!same) continue;
                var item = null, chance = 0, base = 0;
                try{ item = entry.value.getItem(); chance = rbNum(entry.value.getChance(), 0); base = rbNum(entry.value.getBase(), 0); }catch(e){}
                if(item != null){
                    rec.outputs.push({content: item, amount: base + chance, chance: chance, optional: true, liquid: false});
                }
            }
        }

        // 助剂（可选输入组，跳过属于 optionalProducts 的那些）
        for(var oc = 0; oc < optionalCons.length; oc++){
            var ocs = optionalCons[oc];
            if(ocs == null || isOpKey(ocs)) continue;
            var ocList = [];
            try{ ocList = rbSeq(ocs.all()); }catch(e){}
            if(ocList.length === 0) ocList = rbArr(rbField(ocs, "cons"));
            var boost = 1;
            if(boosts != null){
                try{ boost = rbNum(boosts.get(ocs, 1), 1); }catch(e){}
            }
            for(var ok = 0; ok < ocList.length; ok++){
                var oi2 = rbUncReadConsume(ocList[ok], rec.inputs, true);
                rec.power += oi2.p; rec.energyIn += oi2.e;
            }
            if(boost != 1) rec.note = rec.note.length > 0 ? rec.note + " / 助剂 x" + (Math.round(boost * 100) / 100) : "助剂 x" + (Math.round(boost * 100) / 100);
        }

        if(rec.outputs.length > 0 || rec.note.length > 0) out.push(rec);
    }

    // optionalProducts：每个 entry 是另一条配方
    for(var oi = 0; oi < opEntries.length; oi++){
        try{
            var oEntry = opEntries[oi];
            if(oEntry == null) continue;
            var oRec = {block: b, inputs: [], outputs: [], time: 0, power: 0, powerOut: 0, energyIn: 0, energyOut: 0, note: "附加次要生产项", kind: "unc"};
            var oCons = oEntry.key;
            if(oCons != null){
                try{ oRec.time = rbNum(oCons.getCraftTime(), 0); }catch(e){}
                var ocl = [];
                try{ ocl = rbSeq(oCons.all()); }catch(e){}
                if(ocl.length === 0){ try{ ocl = rbArr(rbField(oCons, "cons")); }catch(e){} }
                for(var ock = 0; ock < ocl.length; ock++){
                    var oc2 = rbUncReadConsume(ocl[ock], oRec.inputs, true);
                    oRec.power += oc2.p; oRec.energyIn += oc2.e;
                }
            }
            var oProds = [];
            if(oEntry.value != null){
                try{ oProds = rbSeq(oEntry.value.all()); }catch(e){}
            }
            for(var op = 0; op < oProds.length; op++) rbUncReadProduce(oProds[op], oRec);
            if(oRec.outputs.length > 0) out.push(oRec);
        }catch(e){}
    }

    return out.length > 0 ? out : null;
}

function rbAddRecipe(rec){
    if(rec == null) return;
    RB.recipes.push(rec);
    for(var i = 0; i < rec.outputs.length; i++){
        var o = rec.outputs[i];
        if(o == null || o.content == null) continue;
        var k = rbKey(o.content);
        if(!RB.produceIdx[k]) RB.produceIdx[k] = [];
        RB.produceIdx[k].push(rec);
    }
    for(var j = 0; j < rec.inputs.length; j++){
        var it = rec.inputs[j];
        if(it == null || it.content == null) continue;
        var k2 = rbKey(it.content);
        if(!RB.useIdx[k2]) RB.useIdx[k2] = [];
        RB.useIdx[k2].push(rec);
    }
}

function rbAddBuildUse(item, block){
    if(item == null || block == null) return;
    var k = rbKey(item);
    if(!RB.buildIdx[k]) RB.buildIdx[k] = [];
    RB.buildIdx[k].push(block);
}

function rbAddAmmo(item, block){
    if(item == null || block == null) return;
    var k = rbKey(item);
    if(!RB.ammoIdx[k]) RB.ammoIdx[k] = [];
    var arr = RB.ammoIdx[k];
    var bn = "" + block.name;
    for(var i = 0; i < arr.length; i++){
        if(arr[i] != null && ("" + arr[i].name) === bn) return;
    }
    arr.push(block);
}

// 钻头 / 矿石要单独收集：Floor 一般没有 requirements，会被 rbSkipBlock 过滤掉
function rbCollectRawContent(){
    var blocks = null;
    try{ blocks = Vars.content.blocks(); }catch(e){ return; }
    if(blocks == null) return;
    if(RB.scan.drills == null) RB.scan.drills = [];
    if(RB.scan.ores == null) RB.scan.ores = [];
    var drillSeen = {};
    var oreSeen = {};
    var turrets = 0;
    for(var i = 0; i < blocks.size; i++){
        var b = blocks.get(i);
        if(b == null) continue;
        try{
            if(rbIsTurret(b)){
                turrets++;
                var ammoItems = rbAmmoItemsOfExt(b);
                for(var ai = 0; ai < ammoItems.length; ai++) rbAddAmmo(ammoItems[ai], b);
            }
        }catch(e){}
        try{
            if(b instanceof Drill){
                var dn = "" + b.name;
                if(!drillSeen[dn]){ drillSeen[dn] = true; RB.scan.drills.push(b); }
            }else if(b instanceof Floor && b.itemDrop != null){
                var on = "" + b.name;
                if(!oreSeen[on]){ oreSeen[on] = true; RB.scan.ores.push(b); }
            }
        }catch(e){}
    }
    rbBoot("turret scan: " + turrets + " turrets, ammo contents=" + (function(){ var n = 0; for(var k in RB.ammoIdx){ if(RB.ammoIdx[k] != null) n++; } return n; })());
}

function rbSkipBlock(b){
    try{
        if(b == null) return true;
        var hidden = false;
        try{ hidden = b.isHidden(); }catch(e){ hidden = false; }
        if(hidden) return true;
        if(b.requirements != null || b.consumers != null) return false;
        // 模组里有些机器既没有建造材料也没有 consumers（完全自定义 update），
        // 只要还能读出产出/发电字段就保留，否则才当成空气跳过
        return !rbHasOutputFields(b);
    }catch(e){}
    return false;
}

// 是否带有“产出”相关字段（兼容用自定义逻辑实现的模组机器）
function rbHasOutputFields(b){
    var names = ["outputItems", "outputItem", "outputLiquids", "outputLiquid", "output", "result", "plans", "powerProduction"];
    for(var i = 0; i < names.length; i++){
        try{ if(rbField(b, names[i]) != null) return true; }catch(e){}
    }
    return false;
}

// 收集炮塔弹药：原版 ammoTypes 的 key 是 Item；深空 UncTurret 的 key 是 BaseConsumers（弹药消耗组）
function rbCollectAmmo(b){
    var ammoMap = rbField(b, "ammoTypes");
    if(ammoMap == null){
        try{ ammoMap = b.getAmmoTypes(); }catch(e){ ammoMap = null; }
    }
    if(ammoMap == null) return;

    var entries = rbUncMapEntries(ammoMap);
    for(var i = 0; i < entries.length; i++){
        var e = entries[i];
        if(e == null) continue;
        var key = e.key;
        if(key instanceof Item){ rbAddAmmo(key, b); continue; }
        if(key instanceof Liquid){ rbAddAmmo(key, b); continue; }
        // BaseConsumers：把它的物品消耗当作弹药
        var its = [];
        var cl = [];
        try{ cl = rbSeq(key.all()); }catch(e0){}
        if(cl.length === 0){ try{ cl = rbArr(rbField(key, "cons")); }catch(e0b){} }
        for(var j = 0; j < cl.length; j++){
            var ci = cl[j];
            if(ci == null) continue;
            var ca = [];
            try{ ca = rbArr(ci.getConsItems()); }catch(e1){}
            if(ca.length === 0){ try{ ca = rbArr(rbField(ci, "consItems")); }catch(e1b){} }
            for(var k = 0; k < ca.length; k++){ if(ca[k] != null && ca[k].item != null) its.push(ca[k].item); }
        }
        if(its.length === 0) rbPushAmmoFromValue(e.value, its);
        for(var m = 0; m < its.length; m++) rbAddAmmo(its[m], b);
    }
}

// 从 ammoTypes 的值（BulletType / AmmoDataEntry 等）里尽量挖出物品
function rbPushAmmoFromValue(v, out){
    if(v == null || out == null) return;
    try{
        if(v instanceof Item || v instanceof Liquid){ out.push(v); return; }
    }catch(e){}
    var names = ["item", "items", "ammoItems", "bulletItem", "requirements"];
    for(var i = 0; i < names.length; i++){
        var f = null;
        try{ f = rbField(v, names[i]); }catch(e){ f = null; }
        if(f == null) continue;
        try{
            if(f instanceof Item || f instanceof Liquid){ out.push(f); continue; }
        }catch(e){}
        var arr = rbArr(f);
        for(var j = 0; j < arr.length; j++){
            var it = arr[j];
            if(it == null) continue;
            try{
                if(it instanceof Item || it instanceof Liquid){ out.push(it); }
                else if(it.item != null){ out.push(it.item); }
            }catch(e){}
        }
    }
}

// 是否炮塔（原版 Turret 或分类是 turret 的模组炮塔）
function rbIsTurret(b){
    if(b == null) return false;
    try{ if(b instanceof Turret) return true; }catch(e){}
    try{
        var cat = b.category;
        if(cat != null && ("" + cat.name).toLowerCase() === "turret") return true;
    }catch(e){}
    return false;
}

// 从一个“消耗”对象里取出物品
function rbConsItemsOf(o){
    var out = [];
    if(o == null) return out;
    function take(list){
        var arr = rbArr(list);
        for(var i = 0; i < arr.length; i++){
            var e = arr[i];
            if(e == null) continue;
            try{ if(e instanceof Item || e instanceof Liquid){ out.push(e); continue; } }catch(e1){}
            try{ if(e.item != null) out.push(e.item); }catch(e2){}
        }
    }
    try{ take(o.getConsItems()); }catch(e){}
    try{ take(o.getConsLiquids()); }catch(e){}
    try{ take(rbField(o, "cons")); }catch(e){}
    try{ take(rbField(o, "consItems")); }catch(e){}
    return out;
}

// 分析一个炮塔能用的弹药（尽量覆盖原版 / UniverseCore / 其它模组的写法）
function rbAmmoItemsOfExt(block){
    var out = [];
    var seen = {};
    if(block == null) return out;

    function push(it){
        if(it == null) return;
        try{
            if(!(it instanceof Item) && !(it instanceof Liquid)) return;
        }catch(e){ return; }
        var k = null;
        try{ k = rbKey(it); }catch(e1){ k = null; }
        if(k != null && seen[k]) return;
        if(k != null) seen[k] = true;
        out.push(it);
    }

    function fromMap(map, depth){
        if(map == null || depth > 2) return;
        var entries = rbUncMapEntries(map);
        for(var i = 0; i < entries.length; i++){
            var e = entries[i];
            if(e == null) continue;
            var key = e.key;
            if(key != null){
                try{ if(key instanceof Item || key instanceof Liquid) push(key); }catch(e1){}
                var cl = rbConsItemsOf(key);
                for(var j = 0; j < cl.length; j++) push(cl[j]);
            }
            var its = [];
            rbPushAmmoFromValue(e.value, its);
            for(var m = 0; m < its.length; m++) push(its[m]);
            try{ fromMap(e.value, depth + 1); }catch(e2){}
        }
    }

    // 1) 标准 ammoTypes
    var ammoMap = null;
    try{ ammoMap = rbField(block, "ammoTypes"); }catch(e){ ammoMap = null; }
    if(ammoMap == null){ try{ ammoMap = block.getAmmoTypes(); }catch(e){ ammoMap = null; } }
    if(ammoMap != null){ try{ fromMap(ammoMap, 0); }catch(e){} }

    // 2) 名字里带 ammo 的字段
    try{
        var cls = block.getClass();
        for(var d = 0; cls != null && d < 6; d++){
            var fs = cls.getDeclaredFields();
            for(var f = 0; f < fs.length; f++){
                var fd = fs[f];
                var ln = ("" + fd.getName()).toLowerCase();
                if(ln.indexOf("ammo") < 0) continue;
                try{ fd.setAccessible(true); }catch(e){}
                var v = null;
                try{ v = fd.get(block); }catch(e){ continue; }
                if(v == null) continue;
                try{ if(v instanceof Item || v instanceof Liquid){ push(v); continue; } }catch(e){}
                try{ fromMap(v, 0); }catch(e){}
                var arr = rbArr(v);
                for(var a = 0; a < arr.length; a++){
                    var o = arr[a];
                    if(o == null) continue;
                    try{ if(o instanceof Item || o instanceof Liquid){ push(o); continue; } }catch(e){}
                    var its2 = [];
                    rbPushAmmoFromValue(o, its2);
                    for(var z = 0; z < its2.length; z++) push(its2[z]);
                }
            }
            cls = cls.getSuperclass();
        }
    }catch(e){}
    return out;
}

// 处理单个方块（把它的配方/用途/弹药/建造材料写进索引）
function rbCollectBlock(b){
    if(b == null) return;

    // 1) 生产配方
    var recs = null;
    try{ recs = rbUncRecipes(b); }catch(e){ recs = null; }
    if(recs == null){
        try{ recs = rbVanillaRecipes(b); }catch(e){ recs = null; }
    }
    if(recs != null){
        for(var j = 0; j < recs.length; j++) rbAddRecipe(recs[j]);
    }

    // 2) 发电机（很多模组只有 powerProduction，没有 outputItems）
    try{
        var gen = rbNum(rbField(b, "powerProduction"), 0);
        if(gen > 0){
            var gin = rbInputsOf(b);
            rbAddRecipe({
                block: b,
                inputs: gin.items.concat(gin.liquids),
                outputs: [],
                time: 0,
                power: gin.power * 60,
                powerOut: gen,
                note: "",
                kind: "power"
            });
        }
    }catch(e){}

    // 4) 单位工厂（消耗物品造单位）
    try{
        if(b instanceof UnitFactory){
            var plans = rbSeq(b.plans);
            for(var k = 0; k < plans.length; k++){
                var plan = plans[k];
                if(plan == null) continue;
                var reqs = rbArr(plan.requirements);
                var inList = [];
                for(var m = 0; m < reqs.length; m++){ var st = rbItemStack(reqs[m]); if(st != null) inList.push(st); }
                var unitName = "";
                try{ unitName = plan.unit == null ? "" : plan.unit.localizedName; }catch(e){}
                var urec = rbMakeRecipe(b, inList, [], plan.time, 0, "制造单位 " + unitName, "unit");
                if(urec != null) rbAddRecipe(urec);
            }
        }
    }catch(e){}

    // 5) 炮塔弹药（原版 ItemTurret / 深空 UncTurret / 其他模组的 ammoTypes）
    try{ rbCollectAmmo(b); }catch(e){}

    // 6) 建造材料
    try{
        var req = rbArr(b.requirements);
        for(var q = 0; q < req.length; q++){
            if(req[q] != null && req[q].item != null) rbAddBuildUse(req[q].item, b);
        }
    }catch(e){}

    // 7) 单个 result 字段（采掘类/泵类模组方块）
    try{
        var res = rbField(b, "result");
        if(res instanceof Item && !(b instanceof Drill)){
            var rr = rbMakeRecipe(b, [], [{content: res, amount: 1, liquid: false}], 60, 0, "采掘/产出", "misc");
            if(rr != null) rbAddRecipe(rr);
        }else if(res instanceof Liquid){
            var rl = rbMakeRecipe(b, [], [{content: res, amount: 6, liquid: true}], 60, 0, "", "misc");
            if(rl != null) rbAddRecipe(rl);
        }
    }catch(e){}
}

// 收尾：钻头 × 矿石
function rbFinalizeIndex(){
    if(RB.built) return;
    var drills = RB.scan.drills;
    var ores = RB.scan.ores;
    for(var d = 0; d < drills.length; d++){
        var drill = drills[d];
        var tier = rbNum(rbField(drill, "tier"), 0);
        for(var o = 0; o < ores.length; o++){
            var ore = ores[o];
            var item = null;
            try{ item = ore.itemDrop; }catch(e){}
            if(item == null) continue;
            var hardness = rbNum(item.hardness, 0);
            if(tier < hardness) continue;
            var r2 = rbMakeRecipe(drill, [], [{content: item, amount: 1, liquid: false}], 60, 0, "开采 " + rbName(ore), "drill");
            if(r2 != null){ r2.ore = ore; rbAddRecipe(r2); }
        }
    }

    RB.built = true;
    RB.scan.active = false;
    RB.progressLabel = null;
    if(RB.scan.task != null){
        try{ RB.scan.task.cancel(); }catch(e){}
        RB.scan.task = null;
    }
    var used = RB.scan.started > 0 ? (Date.now() - RB.scan.started) : 0;
    rbLog("索引完成：配方 " + RB.recipes.length + " 条，用时 " + used + "ms");
    rbComputeStats();
    rbBoot("index ready: recipes=" + RB.recipes.length + " drills=" + (RB.stats == null ? "?" : RB.stats.drills) + " ammo=" + (RB.stats == null ? "?" : RB.stats.ammo));

    // 写磁盘缓存
    try{ rbSaveCache(); }catch(e){ rbErr("写缓存失败", e); }

    // 如果有页面在等索引，自动刷新
    if(RB.waitingPage != null && RB.dlg != null && RB.dlg.isShown()){
        var page = RB.waitingPage;
        RB.waitingPage = null;
        rbSchedule(page);
    }
    // 原版信息面板正开着的话，刷新它下面的配方内容
    try{
        if(Vars.ui.content != null && Vars.ui.content.isShown() && RB.vanillaContent != null){
            Vars.ui.content.show(RB.vanillaContent);
        }
    }catch(e){ rbErr("刷新信息面板失败", e); }
}

// 同步构建（预加载调度失败时的兜底）
function rbCollectAll(){
    RB.recipes = []; RB.produceIdx = {}; RB.useIdx = {}; RB.buildIdx = {}; RB.ammoIdx = {}; RB.itemKeys = {};
    var blocks = Vars.content.blocks();
    RB.scan.blocks = [];
    for(var i = 0; i < blocks.size; i++){
        var b = blocks.get(i);
        if(rbSkipBlock(b)) continue;
        RB.scan.blocks.push(b);
    }
    RB.scan.pos = 0;
    RB.scan.started = Date.now();
    RB.scan.drills = [];
    RB.scan.ores = [];
    rbCollectRawContent();
    while(RB.scan.pos < RB.scan.blocks.length){
        var b2 = RB.scan.blocks[RB.scan.pos++];
        try{ rbCollectBlock(b2); }catch(e){}
    }
    rbFinalizeIndex();
}

// 分帧预加载：每帧只处理一小批方块，避免卡死主线程
function rbStartScan(){
    if(RB.built || RB.scan.active) return;
    RB.scan = {blocks: [], pos: 0, drills: [], ores: [], active: true, started: Date.now(), task: null};
    RB.recipes = []; RB.produceIdx = {}; RB.useIdx = {}; RB.buildIdx = {}; RB.ammoIdx = {}; RB.itemKeys = {};
    try{
        var blocks = Vars.content.blocks();
        for(var i = 0; i < blocks.size; i++){
            var b = blocks.get(i);
            if(rbSkipBlock(b)) continue;
            RB.scan.blocks.push(b);
        }
    }catch(e){ rbErr("收集方块失败", e); }
    rbCollectRawContent();

    rbLog("索引预加载开始：" + RB.scan.blocks.length + " 个方块，钻头 " + RB.scan.drills.length + "，矿石 " + RB.scan.ores.length);
    try{
        // 注意：Timer.schedule(task, delay) 只执行一次，这里用 (Runnable, delay, interval) 周期执行
        RB.scan.task = Timer.schedule(run(function(){
            try{ rbScanTick(); }catch(e){ rbErr("预加载出错", e); }
        }), 0.0, 0.02);
    }catch(e){
        rbErr("预加载调度失败，等首次打开时再同步构建", e);
        RB.scan.active = false;
    }
}

function rbScanTick(){
    if(RB.built || !RB.scan.active) return;
    var t0 = Date.now();
    // 每帧最多占 6ms，保证界面还能动
    while(RB.scan.pos < RB.scan.blocks.length && (Date.now() - t0) < 6){
        var b = RB.scan.blocks[RB.scan.pos++];
        try{ rbCollectBlock(b); }catch(e){}
    }
    if(RB.scan.pos >= RB.scan.blocks.length){
        rbFinalizeIndex();
    }else{
        // 实时更新进度文字（不重建页面）
        if(RB.progressLabel != null){
            try{
                RB.progressLabel.setText("[lightgray]进度 " + rbIndexProgress() + "%（" + RB.scan.pos + " / " + RB.scan.blocks.length + " 个方块），建完会自动显示页面。");
            }catch(e){}
        }
    }
}

function rbComputeStats(){
    var st = {recipes: RB.recipes.length, drills: 0, ammo: 0, builds: 0};
    for(var i = 0; i < RB.recipes.length; i++){
        if(RB.recipes[i] != null && RB.recipes[i].kind === "drill") st.drills++;
    }
    for(var k in RB.ammoIdx){ if(RB.ammoIdx[k] != null) st.ammo += RB.ammoIdx[k].length; }
    for(var k2 in RB.buildIdx){ if(RB.buildIdx[k2] != null) st.builds += RB.buildIdx[k2].length; }
    RB.stats = st;
    rbLog("索引统计：配方 " + st.recipes + "，钻头配方 " + st.drills + "，弹药 " + st.ammo + "，建造 " + st.builds);
}

function rbEnsureIndex(){
    if(RB.built) return;
    rbStartScan();
    // 兜底：如果扫描任务调度了但一直没进度，打开页面时同步构建
    if(RB.scan.active && RB.scan.pos === 0 && RB.scan.started > 0 && (Date.now() - RB.scan.started) > 4000){
        rbErr("预加载没有进展，改为同步构建");
        RB.scan.active = false;
        if(RB.scan.task != null){ try{ RB.scan.task.cancel(); }catch(e){} RB.scan.task = null; }
        try{ rbCollectAll(); }catch(e){ RB.built = true; rbErr("索引构建失败", e); }
    }
    // 如果调度失败（预加载没跑起来），第一次打开时同步构建（旧行为）
    if(!RB.built && !RB.scan.active){
        try{ rbCollectAll(); }catch(e){ RB.built = true; rbErr("索引构建失败", e); }
    }
}

function rbIndexProgress(){
    var total = RB.scan.blocks == null ? 0 : RB.scan.blocks.length;
    if(total <= 0) return 0;
    return Math.floor(RB.scan.pos * 100 / total);
}

// ---------------------------------------------------------------- 磁盘缓存

var RB_CACHE_FILE = "recipebook-index.txt";
var RB_CACHE_VER = "RB8";

function rbContentMap(){
    if(RB.contentMap != null) return RB.contentMap;
    var m = {};
    function add(list){
        if(list == null) return;
        for(var i = 0; i < list.size; i++){
            var c = list.get(i);
            if(c == null) continue;
            try{ m[rbKey(c)] = c; }catch(e){}
        }
    }
    try{ add(Vars.content.items()); add(Vars.content.liquids()); add(Vars.content.blocks()); }catch(e){}
    RB.contentMap = m;
    return m;
}

function rbCacheKey(){
    try{
        var s = "";
        try{ s += "" + Vars.build; }catch(e){}
        var mods = Vars.mods.list();
        for(var i = 0; i < mods.size; i++){
            var lm = mods.get(i);
            var nm = "?", vr = "?", mt = "";
            try{ nm = lm.meta.name; vr = "" + lm.meta.version; }catch(e){}
            // 本地改过的模组经常不改版本号，带上文件时间才能让旧索引失效
            try{ if(lm.file != null) mt = "" + lm.file.lastModified(); }catch(e){}
            s += "|" + nm + "@" + vr + "#" + mt;
        }
        s += "|c:" + rbContentSignature();
        return s;
    }catch(e){ return ""; }
}

// 内容签名：模组换了内容但没改版本号时，缓存也能失效
function rbContentSignature(){
    var h = 0;
    function mix(str){
        str = "" + str;
        for(var i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
    }
    function list(seq){
        if(seq == null) return;
        mix(seq.size);
        for(var i = 0; i < seq.size; i++){
            var c = seq.get(i);
            try{ mix(c.name); }catch(e){}
        }
    }
    try{
        list(Vars.content.blocks());
        list(Vars.content.items());
        list(Vars.content.liquids());
    }catch(e){}
    return h;
}

function rbEncStacks(list){
    var parts = [];
    for(var i = 0; i < list.length; i++){
        var st = list[i];
        if(st == null || st.content == null) continue;
        var k = rbKey(st.content);
        parts.push(k + ":" + rbNum(st.amount, 0) + ":" + (st.perSec ? 1 : 0) + ":" + (st.optional ? 1 : 0) + ":" + (st.chance == null ? "" : rbNum(st.chance, 0)));
    }
    return parts.join("~");
}

function rbDecStacks(str, map){
    var out = [];
    if(str == null || str.length === 0) return out;
    var parts = str.split("~");
    for(var i = 0; i < parts.length; i++){
        var part = parts[i];
        var ci = part.indexOf(":");
        if(ci <= 0) continue;
        var type = part.substring(0, ci);
        var rest = part.substring(ci + 1);
        var f = rest.split(":");
        if(f.length < 5) continue;
        var c = map[type + ":" + f[0]];
        if(c == null) continue;
        var st = {content: c, amount: rbNum(f[1], 0), perSec: f[2] === "1", optional: f[3] === "1"};
        if(f[4] !== "") st.chance = rbNum(f[4], 0);
        out.push(st);
    }
    return out;
}

function rbSaveCache(){
    if(RB.recipes.length === 0) return;
    var lines = [RB_CACHE_VER + "\t" + rbCacheKey() + "\t" + RB.version];
    for(var i = 0; i < RB.recipes.length; i++){
        var r = RB.recipes[i];
        if(r == null || r.block == null) continue;
        var note = ("" + (r.note == null ? "" : r.note)).replace(/[\t\n\r]/g, " ");
        lines.push(["R", rbKey(r.block), rbNum(r.time, 0), rbNum(r.power, 0), rbNum(r.powerOut, 0), rbNum(r.energyIn, 0), rbNum(r.energyOut, 0), (r.kind == null ? "" : r.kind), note, rbEncStacks(r.inputs), rbEncStacks(r.outputs), (r.ore == null ? "" : rbKey(r.ore))].join("\t"));
    }
    for(var k in RB.buildIdx){
        var list = RB.buildIdx[k];
        for(var j = 0; j < list.length; j++) lines.push("B\t" + k + "\t" + rbKey(list[j]));
    }
    for(var k2 in RB.ammoIdx){
        var list2 = RB.ammoIdx[k2];
        for(var j2 = 0; j2 < list2.length; j2++) lines.push("A\t" + k2 + "\t" + rbKey(list2[j2]));
    }
    var fi = Core.settings.getDataDirectory().child(RB_CACHE_FILE);
    fi.writeString(lines.join("\n"));
    rbLog("索引已缓存：" + lines.length + " 行");
}

function rbLoadCache(){
    try{
        var fi = Core.settings.getDataDirectory().child(RB_CACHE_FILE);
        if(!fi.exists()) return false;
        var text = fi.readString();
        if(text == null || text.length === 0) return false;
        var lines = text.split("\n");
        if(lines.length < 2) return false;
        var head = lines[0].split("\t");
        if(head[0] !== RB_CACHE_VER) return false;
        if(head[1] !== rbCacheKey()){ rbLog("缓存失效：游戏或模组变过"); return false; }
        if(head[2] !== RB.version) return false;

        var map = rbContentMap();
        var recs = [];
        var pairs = [];
        for(var i = 1; i < lines.length; i++){
            var L = lines[i];
            if(L == null || L.length === 0) continue;
            var f = L.split("\t");
            if(f[0] === "R" && f.length >= 11){
                var block = map[f[1]];
                if(block == null) continue;
                recs.push({
                    block: block,
                    inputs: rbDecStacks(f[9], map),
                    outputs: rbDecStacks(f[10], map),
                    time: rbNum(f[2], 0), power: rbNum(f[3], 0), powerOut: rbNum(f[4], 0),
                    energyIn: rbNum(f[5], 0), energyOut: rbNum(f[6], 0),
                    note: f[8], kind: f[7],
                    ore: (f.length > 11 && f[11] !== "") ? (map[f[11]] || null) : null
                });
            }else if((f[0] === "B" || f[0] === "A") && f.length >= 3){
                pairs.push(f);
            }
        }
        if(recs.length === 0) return false;

        RB.recipes = [];
        RB.produceIdx = {}; RB.useIdx = {}; RB.buildIdx = {}; RB.ammoIdx = {}; RB.itemKeys = {};
        for(var r = 0; r < recs.length; r++) rbAddRecipe(recs[r]);
        for(var p = 0; p < pairs.length; p++){
            var pf = pairs[p];
            var a = map[pf[1]];
            var b2 = map[pf[2]];
            if(a == null || b2 == null) continue;
            if(pf[0] === "B") rbAddBuildUse(a, b2); else rbAddAmmo(a, b2);
        }
        RB.built = true;
        rbComputeStats();
    rbBoot("index ready: recipes=" + RB.recipes.length + " drills=" + (RB.stats == null ? "?" : RB.stats.drills) + " ammo=" + (RB.stats == null ? "?" : RB.stats.ammo));
        rbLog("从缓存加载索引：配方 " + RB.recipes.length + " 条");
        return true;
    }catch(e){
        rbErr("读取缓存失败（忽略，重新构建）", e);
        RB.recipes = []; RB.produceIdx = {}; RB.useIdx = {}; RB.buildIdx = {}; RB.ammoIdx = {}; RB.itemKeys = {};
        RB.built = false;
        return false;
    }
}

// ---------------------------------------------------------------- 分页渲染（避免一页塞太多控件卡死）

function rbPagedCards(t, items, makeCard){
    if(items == null || items.length === 0) return;
    var base = 32;
    var holder = new Table();
    holder.left().top();
    t.add(holder).growX().left().row();
    var moreTable = new Table();
    t.add(moreTable).growX().left().row();
    var expanded = false;

    function render(){
        holder.clear();
        var n = expanded ? items.length : Math.min(items.length, base);
        for(var i = 0; i < n; i++){
            var c = null;
            try{ c = makeCard(items[i]); }catch(e){ c = null; }
            if(c != null) holder.add(c).growX().padBottom(5).row();
        }
        moreTable.clear();
        if(items.length > base){
            if(!expanded){
                moreTable.button("展开全部（共 " + items.length + " 条）", Styles.grayt, run(function(){
                    expanded = true;
                    render();
                })).size(440, 60).padTop(4);
            }else{
                moreTable.button("收起（只显示前 " + base + " 条）", Styles.grayt, run(function(){
                    expanded = false;
                    render();
                })).size(440, 60).padTop(4);
            }
        }
    }
    render();
}

function rbPagedIcons(t, contents, iconSize, perRow, defaultCount){
    if(contents == null || contents.length === 0) return;
    perRow = perRow || 8;
    var base = defaultCount == null ? perRow * 4 : defaultCount;
    var holder = new Table();
    holder.left().top();
    t.add(holder).growX().left().row();
    var moreTable = new Table();
    t.add(moreTable).growX().left().row();
    var expanded = false;

    function render(){
        holder.clear();
        var n = expanded ? contents.length : Math.min(contents.length, base);
        for(var i = 0; i < n; i++){
            holder.add(rbIconOnly(contents[i], iconSize)).padRight(6).padBottom(4);
            if((i + 1) % perRow === 0 && (i + 1) < n) holder.row();
        }
        moreTable.clear();
        if(contents.length > base){
            if(!expanded){
                moreTable.button("展开全部（共 " + contents.length + " 个）", Styles.grayt, run(function(){
                    expanded = true;
                    render();
                })).size(440, 60).padTop(4);
            }else{
                moreTable.button("收起（只显示前 " + base + " 个）", Styles.grayt, run(function(){
                    expanded = false;
                    render();
                })).size(440, 60).padTop(4);
            }
        }
    }
    render();
}

// ---------------------------------------------------------------- 界面

function rbChip(content, amount, label){
    var t = new Table();
    try{
        var img = new Image(content.uiIcon);
        img.setScaling(Scaling.fit);
        t.add(img).size(34);
        var txt = label;
        if(txt == null || txt.length === 0){
            if(amount != null && rbNum(amount, 0) > 0) txt = rbAmt(amount);
        }
        if(txt != null && txt.length > 0){
            t.add("[lightgray]" + txt).padLeft(2);
        }
        t.clicked(run(function(){ rbOpen(content); }));
    }catch(e){}
    return t;
}

function rbStackChip(st){
    if(st == null || st.content == null) return null;
    var label = "";
    if(st.chance != null){
        label = Math.round(rbNum(st.chance, 0) * 100) + "%";
    }else if(st.amount != null && rbNum(st.amount, 0) > 0){
        label = rbAmt(st.amount) + (st.perSec ? "/s" : "");
    }
    if(st.optional) label = "?" + label;
    return rbChip(st.content, null, label);
}

function rbIconOnly(content, size){
    var t = new Table();
    try{
        var img = new Image(content.uiIcon);
        img.setScaling(Scaling.fit);
        t.add(img).size(size);
        t.clicked(run(function(){ rbOpen(content); }));
    }catch(e){}
    return t;
}

function rbSection(t, text){
    try{
        var s = new Table();
        s.add("[accent]" + text).left().padTop(12).padBottom(4);
        t.add(s).growX().left().row();
    }catch(e){}
}

function rbCard(rec){
    var card = new Table(Styles.black6);
    try{
        card.margin(8);
        card.left().top();

        var head = new Table();
        head.left();
        head.add(rbIconOnly(rec.block, 38)).padRight(6);
        head.add("[accent]" + rbName(rec.block)).padRight(8);

        var meta = [];
        var secs = rbSecs(rec.time);
        if(secs.length > 0) meta.push(secs);
        var pw = rbPower(rec.power);
        if(pw.length > 0) meta.push("耗电 " + pw + "/秒");
        var pout = rbPower(rec.powerOut);
        if(pout.length > 0) meta.push("发电 " + pout + "/秒");
        var ein = rbPower(rec.energyIn);
        if(ein.length > 0) meta.push("耗能 " + ein + " NF/秒");
        var eout = rbPower(rec.energyOut);
        if(eout.length > 0) meta.push("产中子能 " + eout + " NF/秒");
        if(rec.note != null && rec.note.length > 0) meta.push(rec.note);
        if(meta.length > 0) head.add("[lightgray]" + meta.join("   ")).padRight(4);

        card.add(head).growX().left().row();

        var body = new Table();
        body.left();
        var hasIn = rec.inputs.length > 0;
        if(hasIn){
            body.add("[lightgray]投入").padRight(4);
            for(var i = 0; i < rec.inputs.length; i++){
                var ci = rbStackChip(rec.inputs[i]);
                if(ci != null) body.add(ci).padRight(4);
            }
            body.add("[lightgray]→").padLeft(2).padRight(6);
        }
        if(rec.outputs.length > 0){
            for(var j = 0; j < rec.outputs.length; j++){
                var co = rbStackChip(rec.outputs[j]);
                if(co != null) body.add(co).padRight(4);
            }
        }else if(rec.note == null || rec.note.length === 0){
            body.add("[lightgray]（无物品产出）");
        }
        card.add(body).growX().left().padTop(4).row();
    }catch(e){}
    return card;
}

function rbContentPage(t, content){
    // 头部
    var head = new Table();
    head.left();
    head.add(rbIconOnly(content, 46)).padRight(8);
    head.add("[accent]" + rbName(content));
    t.add(head).growX().left().row();

    var desc = null;
    try{ desc = content.description; }catch(e){}
    if(desc != null && ("" + desc).length > 0){
        var dstr = "" + desc;
        t.add("[lightgray]" + dstr).wrap().growX().left().pad(6).row();
    }

    rbContentSections(t, content);
}

// 物品/液体的配方区块（原版内容面板下方也复用这一段）
function rbContentSections(t, content){
    var key = rbKey(content);

    // 获取方式
    rbSection(t, "获取方式（怎么得到它）");
    var prods = RB.produceIdx[key];
    if(prods == null || prods.length == 0){
        t.add("[lightgray]暂时没找到生产/采集它的方式（可能来自模组的自定义机制）。").wrap().growX().left().pad(4).row();
    }else{
        var sp = rbSplitByCore(prods);
        rbPagedCards(t, sp.ok, rbCard);
        if(sp.partial.length > 0){
            rbCoreLockHeader(t, sp.partial.length, "—— 以下工厂材料不够（有，但数量不足，暂时造不了，" + sp.partial.length + " 条）——");
            rbPagedCards(t, sp.partial, rbCard);
        }
        if(sp.none.length > 0){
            rbCoreLockHeader(t, sp.none.length, "—— 以下工厂完全缺材料（暂时造不了，" + sp.none.length + " 条）——");
            rbPagedCards(t, sp.none, rbCard);
        }
    }

    // 用途
    var uses = RB.useIdx[key];
    rbSection(t, "用途（拿它做什么）");
    if(uses == null || uses.length == 0){
        t.add("[lightgray]暂时没找到用到它的配方。").left().pad(4).row();
    }else{
        var su = rbSplitByCore(uses);
        rbPagedCards(t, su.ok, rbCard);
        if(su.partial.length > 0){
            rbCoreLockHeader(t, su.partial.length, "—— 以下工厂材料不够（有，但数量不足，暂时造不了，" + su.partial.length + " 条）——");
            rbPagedCards(t, su.partial, rbCard);
        }
        if(su.none.length > 0){
            rbCoreLockHeader(t, su.none.length, "—— 以下工厂完全缺材料（暂时造不了，" + su.none.length + " 条）——");
            rbPagedCards(t, su.none, rbCard);
        }
    }

    // 炮塔弹药（分类始终显示，避免“没有这个分类”的疑惑）
    var ammo = RB.ammoIdx[key];
    rbSection(t, "作为炮塔弹药");
    if(ammo == null || ammo.length === 0){
        t.add("[gray]（没有发现它被用作炮塔弹药）").left().pad(4).row();
    }else{
        rbPagedIcons(t, ammo, 40, 8);
    }

    // 作为建造材料
    var builds = RB.buildIdx[key];
    if(builds != null && builds.length > 0){
        rbSection(t, "作为建筑材料（可建造的方块）");
        rbPagedIcons(t, builds, 40, 8);
    }

    // 索引统计（排查用）
    var st = RB.stats;
    if(st != null){
        var stRow = new Table();
        stRow.left();
        stRow.add("[gray]索引：配方 " + st.recipes + " 条 · 钻头 " + st.drills + " · 弹药 " + st.ammo + " · 建造 " + st.builds).left();
        t.add(stRow).growX().left().padTop(8).row();
    }

    // 关系图入口
    var treeBtn = new Table();
    treeBtn.center();
    treeBtn.button("展开关系列表（材料 / 用途）", Styles.grayt, run(function(){ rbOpenTree(content); })).size(460, 68);
    t.add(treeBtn).growX().padTop(16).row();
}

// 返回上一页（原版信息页 + 配方追加）
function rbVanillaBack(){
    if(RB.vhist == null || RB.vhist.length < 2) return;
    RB.vhist.pop();
    var prev = RB.vhist[RB.vhist.length - 1];
    if(prev == null) return;
    var ok = false;
    try{
        if(Vars.ui.content != null){ Vars.ui.content.show(prev); ok = true; }
    }catch(e){ rbErr("返回上一页失败", e); }
    if(!ok){
        try{ rbShowContent(prev, true); }catch(e2){}
    }
}

// 把配方内容追加到信息面板的下面（由 ContentInfoDialog 的扩展点调用）
function rbAppendTo(table, content){
    if(content == null || table == null) return false;
    RB.vanillaContent = content;

    var box = new Table();
    box.left().top();
    box.margin(8);

    var hasContent = false;
    if(RB.vhist != null && RB.vhist.length > 1){
        hasContent = true;
        var backRow = new Table();
        backRow.left();
        backRow.button("← 返回上一页", Styles.grayt, run(rbVanillaBack)).size(320, 56);
        box.add(backRow).left().padBottom(4).row();
    }

    box.add("[accent]—— 配方速查 ——").left().padTop(12).padBottom(6).row();
    if(content instanceof Block){
        var own = [];
        for(var i = 0; i < RB.recipes.length; i++){
            var r = RB.recipes[i];
            if(r != null && r.block != null && r.block.name === content.name) own.push(r);
        }
        if(own.length > 0){
            hasContent = true;
            if(!RB.built){
                box.add("[lightgray]正在建立配方索引…（建完会自动刷新）").left().row();
            }else{
                rbSection(box, "它的生产配方");
                rbPagedCards(box, own, rbCard);
            }
        }
    }else if(content instanceof Item || content instanceof Liquid){
        hasContent = true;
        if(!RB.built){
            box.add("[lightgray]正在建立配方索引…（建完会自动刷新）").left().row();
        }else{
            rbContentSections(box, content);
        }
    }

    if(!hasContent) return false;

    try{
        table.row();
        table.add(box).fillX();
        table.row();
        table.invalidateHierarchy();
        return true;
    }catch(e){
        rbErr("插入附加内容失败", e);
    }
    return false;
}

// 打开一个内容：永远先显示原版信息，再把配方内容接在下面
function rbShowContent(content, noHist){
    if(content == null) return;
    if(!noHist){
        try{
            var last = RB.vhist.length > 0 ? RB.vhist[RB.vhist.length - 1] : null;
            if(last == null || last.name !== content.name){
                RB.vhist.push(content);
                if(RB.vhist.length > 20) RB.vhist.shift();
            }
        }catch(e){}
    }
    if(!RB.built) rbEnsureIndex();
    var shown = false;
    try{
        if(Vars.ui.content != null){
            Vars.ui.content.show(content);
            shown = true;
        }
    }catch(e){
        rbErr("显示内容信息失败", e);
    }
    if(!shown && (content instanceof Item || content instanceof Liquid)){
        // 面板不可用时的兜底：打开自己的页面
        var page = {c: content, tree: false};
        RB.hist.push(page);
        rbSchedule(page);
    }
}

function rbBlockPage(t, block){
    var head = new Table();
    head.left();
    head.add(rbIconOnly(block, 46)).padRight(8);
    head.add("[accent]" + rbName(block));
    t.add(head).growX().left().row();

    var desc = null;
    try{ desc = block.description; }catch(e){}
    if(desc != null && ("" + desc).length > 0){
        var dstr = "" + desc;
        t.add("[lightgray]" + dstr).wrap().growX().left().pad(6).row();
    }

    // 建造材料
    var req = rbArr(block.requirements);
    if(req.length > 0){
        rbSection(t, "建造材料");
        var row = new Table();
        row.left();
        for(var i = 0; i < req.length; i++){
            if(req[i] == null || req[i].item == null) continue;
            row.add(rbChip(req[i].item, req[i].amount)).padRight(8).padBottom(4);
        }
        t.add(row).growX().left().row();
    }

    // 这个方块自己的生产配方
    var own = [];
    for(var j = 0; j < RB.recipes.length; j++){
        var r = RB.recipes[j];
        if(r != null && r.block != null && (r.block != null && r.block.name == block.name)) own.push(r);
    }
    if(own.length > 0){
        rbSection(t, "它的生产配方");
        for(var k = 0; k < own.length; k++){
            t.add(rbCard(own[k])).growX().padBottom(6).row();
        }
    }

    // 它消耗的东西
    var ins = rbInputsOf(block);
    if(ins.items.length > 0 || ins.liquids.length > 0){
        rbSection(t, "它消耗的东西");
        var row3 = new Table();
        row3.left();
        var all = ins.items.concat(ins.liquids);
        for(var m = 0; m < all.length; m++){
            row3.add(rbChip(all[m].content, all[m].amount)).padRight(8);
        }
        t.add(row3).growX().left().row();
    }

    // 原版详情
    var btn = new Table();
    btn.button("原版详细信息", Styles.grayt, run(function(){
        try{ if(Vars.ui.content != null) Vars.ui.content.show(block); }catch(e){}
    })).size(320, 64);
    t.add(btn).padTop(14).row();
}

// ---------------------------------------------------------------- 配方可用性（当前核心有没有这台机器的建造材料）

function rbCoreBuild(){
    try{
        if(Vars.player == null) return null;
        var team = Vars.player.team();
        if(team == null) return null;
        try{ var c = team.core(); if(c != null) return c; }catch(e){}
        try{ var cs = team.cores(); if(cs != null && cs.size > 0) return cs.first(); }catch(e){}
    }catch(e){}
    return null;
}

function rbCoreItemCount(item){
    if(item == null) return -1;
    try{ if(Vars.state != null && Vars.state.rules != null && Vars.state.rules.infiniteResources) return -1; }catch(e){}
    var core = rbCoreBuild();
    if(core == null) return -1;
    try{
        return rbNum(core.items.get(item), 0);
    }catch(e){
        return -1;
    }
}

// 0 = 材料够；1 = 有但数量不够；2 = 完全缺某种材料
function rbRecipeStatus(rec){
    if(rec == null || rec.block == null) return 0;
    var req = [];
    try{ req = rbArr(rec.block.requirements); }catch(e){ return 0; }
    var partial = false;
    var missing = false;
    for(var i = 0; i < req.length; i++){
        var st = req[i];
        if(st == null || st.item == null) continue;
        var have = rbCoreItemCount(st.item);
        if(have < 0) return 0;
        var need = rbNum(st.amount, 0);
        if(have <= 0) missing = true;
        else if(have < need) partial = true;
    }
    if(missing) return 2;
    if(partial) return 1;
    return 0;
}

// 把配方分成三组：材料够 / 有但不够 / 完全缺
function rbSplitByCore(list){
    var ok = [];
    var partial = [];
    var none = [];
    var res = {ok: ok, partial: partial, none: none};
    if(list == null) return res;
    for(var i = 0; i < list.length; i++){
        var r = list[i];
        if(r == null) continue;
        var st = 0;
        try{ st = rbRecipeStatus(r); }catch(e){ st = 0; }
        if(st === 2) none.push(r);
        else if(st === 1) partial.push(r);
        else ok.push(r);
    }
    return res;
}

function rbCoreLockHeader(t, count, title){
    try{
        if(title == null || title.length === 0){
            title = "—— 以下工厂 / 建筑当前核心材料不足（暂时造不了，" + count + " 条）——";
        }
        var box = new Table();
        box.left();
        box.add("[orange]" + title).left().padTop(14).padBottom(4);
        t.add(box).growX().left().row();
        var line = new Table();
        line.left();
        line.add(rbRelLine()).height(2).growX();
        t.add(line).growX().left().padBottom(6).row();
    }catch(e){}
}

// ---------------------------------------------------------------- 配方关系图（类似 Create 的 Ponder：往前 / 往后看）

RB.rel = {expand: {}, more: {}, last: ""};

function rbRelToggle(path){
    RB.rel.expand[path] = !RB.rel.expand[path];
    RB.rel.last = path;
    rbSchedule(RB.hist[RB.hist.length - 1], true);
}

function rbRelMore(path, kind){
    var k = path + "#" + kind;
    RB.rel.more[k] = (RB.rel.more[k] || 0) + 1;
    rbSchedule(RB.hist[RB.hist.length - 1], true);
}

function rbRelExpanded(path){
    return !!RB.rel.expand[path];
}

function rbRelMoreCount(path, kind){
    return RB.rel.more[path + "#" + kind] || 0;
}

function rbRelHas(content){
    if(content == null) return false;
    var k = rbKey(content);
    var prods = RB.produceIdx[k];
    var uses = RB.useIdx[k];
    var builds = RB.buildIdx[k];
    var ammos = RB.ammoIdx[k];
    return (prods != null && prods.length > 0) || (uses != null && uses.length > 0)
        || (builds != null && builds.length > 0) || (ammos != null && ammos.length > 0);
}

// 连线（细长的高亮色 Image）
function rbRelLine(){
    var img = new Image(Styles.accentDrawable);
    try{ img.setScaling(Scaling.stretch); }catch(e){}
    return img;
}

function rbRelIndent(){
    var wrap = new Table();
    wrap.left().top();
    wrap.add(rbRelLine()).width(2).growY().padRight(10);
    var inner = new Table();
    inner.left().top();
    wrap.add(inner).growX().left();
    return {wrap: wrap, inner: inner};
}

// 关系图节点：图标 + 名称（点击打开详细界面）
function rbRelChip(content, label){
    var t = new Table();
    try{
        var img = new Image(content.uiIcon);
        img.setScaling(Scaling.fit);
        t.add(img).size(36);
        var txt = rbName(content);
        if(label != null && label.length > 0) txt += " " + label;
        t.add("[lightgray]" + txt).padLeft(4);
        t.clicked(run(function(){ rbOpen(content); }));
    }catch(e){}
    return t;
}

function rbSortDrillFirst(list){
    if(list == null || list.length < 2) return list;
    var out = list.slice(0);
    out.sort(function(a, b){
        var ka = (a != null && a.kind === "drill") ? 0 : 1;
        var kb = (b != null && b.kind === "drill") ? 0 : 1;
        return ka - kb;
    });
    return out;
}

function rbRelSection(t, text){
    var row = new Table();
    row.left();
    row.add("[accent]" + text).left().padTop(8).padBottom(2);
    t.add(row).growX().left().row();
}

// 一个节点：点击图标/名字打开它的详细界面；点「＋」在原地展开它的上下游关系
function rbRelNode(t, content, path, depth, chain, label){
    if(content == null) return;
    var key = rbKey(content);
    var cycle = false;
    for(var i = 0; i < chain.length; i++){
        if(chain[i] === key){ cycle = true; break; }
    }

    var row = new Table();
    row.left();
    if(depth > 0) row.add().width(Math.min(depth, 10) * 12);

    row.add(rbRelChip(content, label)).pad(2);

    if(!cycle && rbRelHas(content)){
        row.button(rbRelExpanded(path) ? "-" : "+", Styles.grayt, run(function(){ rbRelToggle(path); })).size(56, 56).padLeft(4);
    }else if(cycle){
        row.add("[gray](环)").padLeft(4);
    }
    t.add(row).growX().left().row();

    if(RB.rel.last === path){
        var hl = new Table();
        hl.left();
        hl.add(rbRelLine()).height(3).growX();
        t.add(hl).growX().left().padBottom(3).row();
    }

    if(rbRelExpanded(path) && !cycle){
        var blk = rbRelIndent();
        var chain2 = chain.concat([key]);
        rbRelGroups(blk.inner, content, path, depth + 1, chain2);
        t.add(blk.wrap).growX().left().row();
    }
}

function rbRelGroups(t, content, path, depth, chain){
    var key = rbKey(content);
    var prods = RB.produceIdx[key];
    var uses = RB.useIdx[key];
    var builds = RB.buildIdx[key];
    var ammos = RB.ammoIdx[key];
    var any = false;

    if(prods != null && prods.length > 0){
        rbRelSection(t, "▲ 组成材料（材料 → 本物品）");
        rbRelRecipes(t, rbSortDrillFirst(prods), path, "up", depth, chain, content);
        any = true;
    }
    var showUses = depth <= 1;
    if(showUses && ((uses != null && uses.length > 0) || (builds != null && builds.length > 0) || (ammos != null && ammos.length > 0))){
        rbRelSection(t, "▼ 用途（本物品 → 产物）");
        if(uses != null && uses.length > 0) rbRelRecipes(t, uses, path, "down", depth, chain, content);
        if(showUses && builds != null && builds.length > 0) rbRelBlockChips(t, builds, path, "build", "用于建造", depth);
        if(showUses && ammos != null && ammos.length > 0) rbRelBlockChips(t, ammos, path, "ammo", "作为炮塔弹药", depth);
        any = true;
    }
    if(!any){
        t.add("[gray]没有找到配方关系。").left().pad(4).row();
    }
}

// 一条配方：机器行 + 它消耗/产出的物品节点
function rbRelRecipes(t, recipes, path, kind, depth, chain, self){
    var base = 6;
    var split = rbSplitByCore(recipes);
    var ordered = split.ok.concat(split.partial).concat(split.none);
    var partialFrom = split.ok.length;
    var lockedFrom = split.ok.length + split.partial.length;
    var allKey = path + "#" + kind + "#all";
    var expanded = !!RB.rel.more[allKey];
    var limit = expanded ? ordered.length : Math.min(ordered.length, base);
    var padLeft = Math.min(depth, 10) * 12;

    for(var i = 0; i < limit; i++){
        if(i === partialFrom && split.partial.length > 0){
            rbCoreLockHeader(t, split.partial.length, "—— 以下工厂材料不够（有，但数量不足，暂时造不了，" + split.partial.length + " 条）——");
        }
        if(i === lockedFrom && split.none.length > 0){
            rbCoreLockHeader(t, split.none.length, "—— 以下工厂完全缺材料（暂时造不了，" + split.none.length + " 条）——");
        }
        var rec = ordered[i];
        if(rec == null || rec.block == null) continue;

        var mrow = new Table();
        mrow.left();
        mrow.add(rbIconOnly(rec.block, 24)).padRight(4);
        mrow.add("[lightgray]" + rbName(rec.block)).padRight(6);
        var meta = [];
        var secs = rbSecs(rec.time);
        if(secs.length > 0) meta.push(secs);
        var pw = rbPower(rec.power);
        if(pw.length > 0) meta.push("电 " + pw);
        if(meta.length > 0) mrow.add("[gray]" + meta.join(" ")).padRight(4);
        if(rec.note != null && rec.note.length > 0) mrow.add("[gray]" + rec.note).padRight(4);
        mrow.add("[accent]→");
        t.add(mrow).growX().left().padLeft(padLeft).row();

        var stacks = kind === "up" ? rec.inputs : rec.outputs;
        var childBase = path + "/" + kind + i + "_";
        var shown = 0;
        for(var j = 0; j < stacks.length; j++){
            var st = stacks[j];
            if(st == null || st.content == null) continue;
            if(rbSameContent(st.content, self)) continue;
            var label = "";
            if(st.chance != null){
                label = Math.round(rbNum(st.chance, 0) * 100) + "%";
            }else if(st.amount != null && rbNum(st.amount, 0) > 0){
                label = "×" + rbAmt(st.amount) + (st.perSec ? "/s" : "");
            }
            if(st.optional) label = "?" + label;
            rbRelNode(t, st.content, childBase + j, depth + 1, chain, label);
            shown++;
        }
        if(shown === 0){
            t.add("[gray]（没有其它物品）").left().padLeft(padLeft + 12).row();
        }
    }

    if(ordered.length > base){
        var b = new Table();
        b.left();
        if(!expanded){
            b.button("展开全部配方（共 " + ordered.length + " 条）", Styles.grayt, run(function(){
                RB.rel.more[allKey] = true;
                rbSchedule(RB.hist[RB.hist.length - 1], true);
            })).size(440, 56).padTop(2);
        }else{
            b.button("收起配方（只显示前 " + base + " 条）", Styles.grayt, run(function(){
                RB.rel.more[allKey] = false;
                rbSchedule(RB.hist[RB.hist.length - 1], true);
            })).size(440, 56).padTop(2);
        }
        t.add(b).growX().left().row();
    }
}

// 建造 / 弹药这类“用途”节点（方块）
function rbRelBlockChips(t, blocks, path, kind, title, depth){
    var base = 12;
    var allKey = path + "#" + kind + "#all";
    var expanded = !!RB.rel.more[allKey];
    var limit = expanded ? blocks.length : Math.min(blocks.length, base);
    var padLeft = Math.min(depth, 10) * 12;

    var head = new Table();
    head.left();
    head.add("[gray]" + title + "：").left().padLeft(padLeft);
    t.add(head).growX().left().row();

    var holder = new Table();
    holder.left();
    for(var i = 0; i < limit; i++){
        if(blocks[i] == null) continue;
        holder.add(rbIconOnly(blocks[i], 34)).padRight(5).padBottom(4);
        if((i + 1) % 6 === 0) holder.row();
    }
    t.add(holder).growX().left().padLeft(padLeft + 6).row();

    if(blocks.length > base){
        var b = new Table();
        b.left();
        if(!expanded){
            b.button("展开全部（共 " + blocks.length + " 个）", Styles.grayt, run(function(){
                RB.rel.more[allKey] = true;
                rbSchedule(RB.hist[RB.hist.length - 1], true);
            })).size(440, 56).padTop(2);
        }else{
            b.button("收起（只显示前 " + base + " 个）", Styles.grayt, run(function(){
                RB.rel.more[allKey] = false;
                rbSchedule(RB.hist[RB.hist.length - 1], true);
            })).size(440, 56).padTop(2);
        }
        t.add(b).growX().left().row();
    }
}

function rbTreePage(t, content){
    // 列表模式（关系图渲染失败时的兜底 / 手动切换）
    rbTreeListPage(t, content);
}

function rbTreeListPage(t, content){
    var tip = new Table();
    tip.left();
    tip.add("[lightgray]箭头方向 = 物料流向：材料 → 本物品 → 产物。点「＋」原地展开关系，点材料名打开它的详细界面。").wrap().growX().left().padBottom(2);
    t.add(tip).growX().left().row();
    rbRelNode(t, content, "root", 0, [], "");
}

// ---------------------------------------------------------------- 配方关系图（仿原版研究树：图标节点 + 连线 + 拖动/缩放）

var RB_TREE = {NODE: 64, GAP_X: 104, LEVEL_H: 160, MAX_SIDE: 7, MAX_RECIPES: 5};

// 收集以某内容为中心的一圈关系：上面=材料，下面=用途/建造/弹药
function rbTreeData(root){
    var nodes = [];
    var edges = [];
    var seen = {};
    var rootNode = {content: root, x: 0, y: 0, rank: 0, w: RB_TREE.NODE, h: RB_TREE.NODE, isRoot: true};
    nodes.push(rootNode);
    try{ seen[rbKey(root)] = true; }catch(e){}

    function addNode(content, rank){
        if(content == null) return null;
        var k = null;
        try{ k = rbKey(content); }catch(e){ k = null; }
        if(k != null && seen[k]) return null;
        if(k != null) seen[k] = true;
        var n = {content: content, x: 0, y: 0, rank: rank, w: RB_TREE.NODE, h: RB_TREE.NODE};
        nodes.push(n);
        return n;
    }

    function sideCount(rank){
        var c = 0;
        for(var i = 0; i < nodes.length; i++){
            if(nodes[i].rank === rank) c++;
        }
        return c;
    }

    // 上游：谁生产它
    try{
        var prods = rbSortDrillFirst(RB.produceIdx[rbKey(root)]);
        if(prods != null){
            var lim = Math.min(prods.length, RB_TREE.MAX_RECIPES);
            for(var i2 = 0; i2 < lim; i2++){
                if(sideCount(-1) >= RB_TREE.MAX_SIDE) break;
                var rec = prods[i2];
                if(rec == null) continue;
                var made = 0;
                if(rec.inputs != null){
                    for(var j2 = 0; j2 < rec.inputs.length; j2++){
                        if(sideCount(-1) >= RB_TREE.MAX_SIDE) break;
                        var st = rec.inputs[j2];
                        if(st == null || st.content == null) continue;
                        if(st.optional) continue;
                        var n1 = addNode(st.content, -1);
                        if(n1 != null){
                            edges.push({from: n1, to: rootNode});
                            made++;
                        }
                    }
                }
                if(made === 0){
                    var src = rec.ore != null ? rec.ore : null;
                    if(src == null && rec.block != null && rec.inputs == null) src = rec.block;
                    if(src != null){
                        var n2 = addNode(src, -1);
                        if(n2 != null) edges.push({from: n2, to: rootNode});
                    }
                }
            }
        }
    }catch(e){
        rbErr("关系图上游生成失败", e);
    }

    // 下游：它能做什么
    try{
        var uses = RB.useIdx[rbKey(root)];
        if(uses != null){
            var lim2 = Math.min(uses.length, RB_TREE.MAX_RECIPES);
            for(var i3 = 0; i3 < lim2; i3++){
                if(sideCount(1) >= RB_TREE.MAX_SIDE) break;
                var rec2 = uses[i3];
                if(rec2 == null || rec2.outputs == null) continue;
                for(var j3 = 0; j3 < rec2.outputs.length; j3++){
                    if(sideCount(1) >= RB_TREE.MAX_SIDE) break;
                    var st2 = rec2.outputs[j3];
                    if(st2 == null || st2.content == null) continue;
                    if(rbSameContent(st2.content, root)) continue;
                    var n3 = addNode(st2.content, 1);
                    if(n3 != null) edges.push({from: rootNode, to: n3});
                }
            }
        }
        var builds = RB.buildIdx[rbKey(root)];
        if(builds != null){
            var lb = Math.min(builds.length, RB_TREE.MAX_SIDE);
            for(var b2 = 0; b2 < lb; b2++){
                if(sideCount(1) >= RB_TREE.MAX_SIDE) break;
                var n4 = addNode(builds[b2], 1);
                if(n4 != null) edges.push({from: rootNode, to: n4});
            }
        }
        var ammos = RB.ammoIdx[rbKey(root)];
        if(ammos != null){
            var la = Math.min(ammos.length, RB_TREE.MAX_SIDE);
            for(var a2 = 0; a2 < la; a2++){
                if(sideCount(1) >= RB_TREE.MAX_SIDE) break;
                var n5 = addNode(ammos[a2], 1);
                if(n5 != null) edges.push({from: rootNode, to: n5});
            }
        }
    }catch(e2){
        rbErr("关系图下游生成失败", e2);
    }

    // 布局：根在中间，材料在上，用途在下
    var up = [];
    var down = [];
    for(var i4 = 0; i4 < nodes.length; i4++){
        if(nodes[i4].rank < 0) up.push(nodes[i4]);
        else if(nodes[i4].rank > 0) down.push(nodes[i4]);
    }
    function placeRow(list, y){
        for(var i5 = 0; i5 < list.length; i5++){
            list[i5].x = (i5 - (list.length - 1) / 2) * RB_TREE.GAP_X;
            list[i5].y = y;
        }
    }
    placeRow(up, RB_TREE.LEVEL_H);
    placeRow(down, -RB_TREE.LEVEL_H);

    return {root: rootNode, nodes: nodes, edges: edges};
}

function rbTreeLabel(content){
    var nm = "";
    try{ nm = rbName(content); }catch(e){ nm = ""; }
    if(nm.length > 7) nm = nm.substring(0, 7) + "…";
    return nm;
}

function rbTreeClick(content){
    return run(function(){
        try{
            if(RB.tree != null && RB.tree.moved) return;
            rbTreeCenter(content);
        }catch(e){ rbErr("关系图点击失败", e); }
    });
}

function rbTreeCenter(content){
    if(content == null) return;
    var page = {c: content, tree: true};
    RB.hist.push(page);
    RB.tree = null;
    rbSchedule(page);
}

// 每帧把节点/连线摆到正确位置（和原版研究树一样，平移/缩放只是偏移量）
function rbTreeAct(g){
    var t = RB.tree;
    if(t == null || t.view !== g || t.data == null) return;
    var w = g.getWidth();
    var h = g.getHeight();
    if(w < 10 || h < 10) return;

    if(!t.fit){
        t.fit = true;
        var needW = 0;
        var needH = 0;
        for(var i = 0; i < t.data.nodes.length; i++){
            var nn = t.data.nodes[i];
            needW = Math.max(needW, Math.abs(nn.x) + nn.w / 2 + 40);
            needH = Math.max(needH, Math.abs(nn.y) + nn.h / 2 + 40);
        }
        needW = needW * 2;
        needH = needH * 2;
        var sc = Math.min(1, Math.min(w / needW, h / needH));
        if(sc < 0.3) sc = 0.3;
        if(sc > 0.95) sc = 0.95;
        t.zoom = sc;
        t.lastZoom = sc;
        try{ g.setOrigin(Align.center); }catch(e){}
        g.setScale(sc);
    }

    var ox = w / 2 + t.panX;
    var oy = h / 2 + t.panY;
    var R = RB_TREE.NODE / 2;

    for(var l = 0; l < t.lines.length; l++){
        var ln = t.lines[l];
        if(ln.from == null || ln.to == null) continue;
        var ax = ln.from.x + ox;
        var ay = ln.from.y + oy;
        var bx = ln.to.x + ox;
        var by = ln.to.y + oy;
        var dx = bx - ax;
        var dy = by - ay;
        var len = Math.sqrt(dx * dx + dy * dy);
        if(len < 1) continue;
        var ux = dx / len;
        var uy = dy / len;
        var sx = ax + ux * R * 0.95;
        var sy = ay + uy * R * 0.95;
        var ex = bx - ux * R * 1.05;
        var ey = by - uy * R * 1.05;
        var mdx = ex - sx;
        var mdy = ey - sy;
        var mlen = Math.sqrt(mdx * mdx + mdy * mdy);
        if(mlen < 1) continue;
        ln.img.setSize(mlen, 3);
        ln.img.setPosition((sx + ex) / 2, (sy + ey) / 2 - 1.5);
        ln.img.setRotation(Math.atan2(mdy, mdx) * 180 / Math.PI);
    }

    for(var k = 0; k < t.nodes.length; k++){
        var it = t.nodes[k];
        it.btn.setPosition(it.node.x + ox - R, it.node.y + oy - R);
        it.label.setPosition(it.node.x + ox - 70, it.node.y + oy - R - 20);
    }
}

// 仿原版研究树：Group 画布 + 图标节点 + 点节点换中心 + 拖动平移 + 双指缩放
function rbTreeView(root){
    var data = rbTreeData(root);
    var g = new Group();
    try{ g.setTransform(true); }catch(e){}
    RB.tree = {data: data, view: g, panX: 0, panY: 0, zoom: 1, lastZoom: -1, moved: false, fit: false, lines: [], nodes: []};

    // 连线先画（在节点下面）
    for(var i = 0; i < data.edges.length; i++){
        var img = new Image(Styles.accentDrawable);
        try{ img.setScaling(Scaling.stretch); }catch(e){}
        g.addChild(img);
        RB.tree.lines.push({img: img, from: data.edges[i].from, to: data.edges[i].to});
    }

    // 节点图标 + 名字
    for(var j = 0; j < data.nodes.length; j++){
        var node = data.nodes[j];
        var btn = new ImageButton(node.content.uiIcon, Styles.nodei);
        try{ btn.getImage().setScaling(Scaling.fit); }catch(e){}
        try{ btn.resizeImage(RB_TREE.NODE * 0.5); }catch(e){}
        btn.setSize(RB_TREE.NODE, RB_TREE.NODE);
        btn.clicked(rbTreeClick(node.content));
        g.addChild(btn);

        var lb = new Label(rbTreeLabel(node.content));
        try{ lb.setFontScale(0.72); }catch(e){}
        try{ lb.setColor(Color.lightGray); }catch(e){}
        lb.setSize(140, 18);
        g.addChild(lb);
        RB.tree.nodes.push({node: node, btn: btn, label: lb});
    }

    g.update(run(function(){ rbTreeAct(g); }));

    try{
        g.addCaptureListener(new JavaAdapter(ElementGestureListener, {
            pan: function(event, x, y, dx, dy){
                var t = RB.tree;
                if(t == null) return;
                t.panX += dx / t.zoom;
                t.panY += dy / t.zoom;
                t.moved = true;
            },
            zoom: function(event, initialDistance, distance){
                var t = RB.tree;
                if(t == null) return;
                if(t.lastZoom < 0) t.lastZoom = t.zoom;
                var ns = Mathf.clamp((distance / initialDistance) * t.lastZoom, 0.25, 1.4);
                t.zoom = ns;
                try{ g.setOrigin(Align.center); }catch(e){}
                g.setScale(ns);
            },
            touchUp: function(event, x, y, pointer, button){
                var t = RB.tree;
                if(t == null) return;
                t.lastZoom = t.zoom;
            }
        }));
    }catch(e){ rbErr("手势监听安装失败", e); }

    try{ g.released(run(function(){ if(RB.tree != null) RB.tree.moved = false; })); }catch(e){}
    try{ rbBoot("tree view: nodes=" + data.nodes.length + " edges=" + data.edges.length); }catch(e){}
    return g;
}

// ---------------------------------------------------------------- 页面

function rbBuildPage(t, page){
    if(!RB.built){
        RB.waitingPage = page;
        var total = RB.scan.blocks == null ? 0 : RB.scan.blocks.length;
        var pct = rbIndexProgress();
        t.add("[accent]正在建立配方索引…").left().pad(8).row();
        var lbl = new Label("[lightgray]进度 " + pct + "%（" + RB.scan.pos + " / " + total + " 个方块），建完会自动显示页面。");
        RB.progressLabel = lbl;
        t.add(lbl).wrap().growX().left().pad(4).row();
        return;
    }
    if(page.tree) rbTreePage(t, page.c);
    else rbContentPage(t, page.c);
}

function rbDialog(){
    if(RB.dlg == null){
        RB.dlg = new BaseDialog("配方速查");
        try{ RB.dlg.closeOnBack(); }catch(e){}
    }
    return RB.dlg;
}

function rbRender(page, keepScroll){
    // 记住当前滚动位置（点 + / - 重新渲染时保持不动）
    try{
        if(RB.paneRef != null){
            RB.scrollY = RB.paneRef.getScrollY();
            RB.scrollX = RB.paneRef.getScrollX();
        }
    }catch(e){}

    var d = rbDialog();
    var t = d.cont;
    try{
        t.clear();
        t.margin(10);
        t.top();

        var top = new Table();
        top.left();
        if(RB.hist.length > 1){
            top.button("← 返回", Styles.grayt, run(rbBack)).size(180, 62).padRight(8);
        }
        top.add("[accent]" + (page.tree ? ("配方关系图 · " + rbName(page.c)) : rbName(page.c))).growX().left().padLeft(6);
        t.add(top).growX().row();

        var sp = null;

        if(sp == null){
            if(page.tree && RB.built){
                var bar2 = new Table();
                bar2.left();
                bar2.button("返回详情", Styles.grayt, run(function(){ rbBack(); })).size(180, 52).padRight(8);
                bar2.add("[lightgray]点「＋」逐层展开，点物品打开它的详情页").growX().left();
                t.add(bar2).growX().row();
            }
            sp = t.pane(cons(function(p){
                p.top().left();
                p.margin(6);
                try{
                    rbBuildPage(p, page);
                }catch(e){
                    rbErr("页面渲染失败", e);
                    p.add("[scarlet]页面出错了：" + e).wrap().growX().left();
                }
            })).grow().padTop(8).get();
        }
        RB.paneRef = sp;

        if(keepScroll){
            var targetY = RB.scrollY;
            var targetX = RB.scrollX;
            try{ sp.setScrollYForce(targetY); sp.setScrollXForce(targetX); }catch(e){}
            try{
                Core.app.post(run(function(){
                    try{ sp.setScrollYForce(targetY); sp.setScrollXForce(targetX); }catch(e){}
                }));
            }catch(e){}
        }else{
            RB.scrollY = 0;
            RB.scrollX = 0;
        }

        d.buttons.clear();
        d.buttons.button("关闭", Styles.grayt, run(function(){ d.hide(); })).size(200, 64);
    }catch(e){
        rbErr("渲染失败", e);
    }
    if(!d.isShown()){
        try{ d.show(); }catch(e){ rbErr("显示失败", e); }
    }
}

function rbSchedule(page, keepScroll){
    try{
        Core.app.post(run(function(){
            try{ rbRender(page, keepScroll); }catch(e){ rbErr("渲染失败", e); }
        }));
    }catch(e){
        try{ rbRender(page, keepScroll); }catch(e2){ rbErr("渲染失败(同步)", e2); }
    }
}

function rbOpen(content){
    if(content == null) return;
    // 原版信息 + 下方附加配方内容
    rbShowContent(content);
}

function rbOpenTree(content){
    if(content == null) return;
    rbEnsureIndex();
    try{
        if(Vars.ui.content != null && Vars.ui.content.isShown()) Vars.ui.content.hide();
    }catch(e){}
    RB.rel = {expand: {}, more: {}, last: "", view: "list"};
    RB.rel.expand["root|u"] = true;
    RB.rel.expand["root|d"] = true;
    RB.treeSel = content;
    var page = {c: content, tree: true};
    RB.hist.push(page);
    rbSchedule(page);
}

function rbBack(){
    if(RB.hist.length <= 1) return;
    RB.hist.pop();
    rbSchedule(RB.hist[RB.hist.length - 1]);
}

// ---------------------------------------------------------------- 接管信息面板

function rbInit(){
    rbBoot("init start v" + RB.version);
    RB.fieldCache = {};
    // 通过 ContentInfoDialog 的扩展点挂载：不再替换 Vars.ui.content，
    // 其它改信息面板的模组不会被我们覆盖
    try{
        if(RB.hook == null){
            RB.hook = extend(ContentInfoExtension, {
                append: function(table, content){
                    try{ rbAppendTo(table, content); }
                    catch(e){ rbErr("附加配方信息失败", e); }
                }
            });
            ContentInfoDialog.extensions.add(RB.hook);
        }
        rbBoot("extension installed");
        // 面板关掉时清空浏览历史，下次打开不会残留“返回上一页”
        try{
            if(Vars.ui.content != null){
                Vars.ui.content.hidden(run(function(){ RB.vhist = []; }));
            }
        }catch(e2){}
    }catch(e){
        rbErr("挂载内容信息扩展失败", e);
        rbBoot("extension FAIL: " + e);
    }

    // 先尝试从磁盘缓存恢复索引（有缓存就基本秒开）
    var cached = false;
    try{ cached = rbLoadCache(); }catch(e){ rbErr("缓存加载失败", e); rbBoot("cache load FAIL: " + e); }
    rbBoot("cache load = " + cached);

    rbLog("已挂载内容信息扩展（v" + RB.version + "）");
    try{ Vars.ui.showInfoToast("RecipeBook v" + RB.version + " 已加载", 3); }catch(e){}
    // 后台分帧预建索引，避免第一次点开时卡几秒
    if(!cached) rbStartScan();
    rbBoot("scan started");
}

Events.on(ClientLoadEvent, cons(function(e){
    try{ rbInit(); }catch(err){ rbErr("初始化失败", err); }
}));

try{ rbBoot("event listener registered"); }catch(e){}
