Mindustry: 碎星计划 / Project Shattered Star  —  Windows 版
==========================================================

本体版本：Mindustry v160.7（v8 Build 160.7，官方源码，已修改）
修改内容：1)「跃迁」系统已并入原版引擎，原版飞行单位「星辉 / Flare」自带主动跃迁；
          2)「部件系统」已并入原版引擎，星辉与尖刀（Dagger）带可独立损坏的部件；
          3) 建造器可以像铁锈战争那样修理己方单位与部件；
          4) 难度面板的「敌方 AI 智能度」已移除，替换为「偷袭小道」开关（由内置 Neon 提供）。
          不是外挂 Mod：这些代码直接编译进游戏本体。随包另附两个独立第三方模组
          AutoBuild、Neon，首次启动释放到 mods 目录；配方速查已并入本体（内置脚本）。
平台：Windows 10/11 64 位    运行时：内置 Java 17，无需另装 JDK

【怎么玩】
双击本目录下的 Mindustry.exe。游戏本体与官方桌面版一致（UI、玩法、单位、
战役、科技树、电力、液体、蓝图、多人联机全都一样），唯一改动是：
原版「星辉 / Flare」可以主动跃迁 —— 选中它，按住 Alt 蓄力，松开后瞬间投送到
鼠标位置。设置里新增「跃迁」分类，可调总开关、距离、音量、特效与准星。

【部件系统】
把鼠标停在任意单位上，右下角的信息卡里，结构血条下面会逐件列出该单位的部件耐久条（条上带部件名）。
颜色由绿到红表示状态，哪件被打坏、还剩多少一眼可见。

四类部件分别影响：
  移动部件  → 移动速度
  装甲部件  → 护甲与最大生命值
  武器部件  → 射速与冷却
  能力部件  → 该能力是否生效

部件被打坏后按三种方式衰减（每件部件各自配置）：
  固定值  —— 耐久高于阈值时给满额属性，跌破阈值直接掉到下限
  曲线    —— 按耐久比例做幂曲线平滑衰减
  禁用    —— 只要出现损伤就完全失效，修满才恢复

目前挂载情况：
  星辉 / Flare：推进器、轻量化骨架、供弹机构、能力核心（特殊修复）
  尖刀 / Dagger：履带、复合装甲板、精密枪管

能力核心是「特殊修复」部件：默认两把修理枪都碰不了，只能让单位脱战 10 秒自行充能恢复。

打开核心数据库点开任意单位，会多出「部件」与「可修复性」两块：
  部件    —— 逐件列出类型、耐久、衰减方式，以及建造枪 / 修复枪能不能修它（✔ 可修 / ✘ 不可修 / ⓘ 由接口决定）
  可修复性 —— 汇总该单位在两把枪下各有多少部件可修；没有部件的单位显示「仅结构血量」

【修理：建造枪 / 修复枪】
建造枪是建造单位（巨像、多面体）手上的那把，本职是盖建筑，顺手也能修单位；
修复枪只有灾星头上那对治疗炮算数，是专门的修理工具，速度是建造枪的 2 倍。

把准星指向己方受损单位，出现修理光标后按住左键或右键即可持续修复，
顺序固定为先补结构血量、再修部件。修理速度和单位的建造速度无关，只看工具，
而且全是绝对数值、不随目标血量缩放：建造枪每秒补 10 结构血量、10 部件耐久；
修复枪分别是 20 和 20（修一台大机体要好几分钟，不会一秒钟回一大截）。

修理光标只在准星落进单位碰撞箱（hitSize 那个圆）时才出现：
以前是「范围内最近的单位」都会被吸住，隔着一段距离就冒出光标，看着像自动锁定。
这两个数字都在 Components 顶部（repairHullRate / repairComponentRate / repairToolMultiplier），
改一处全局生效。想按「一把枪一套速度」来调，就直接把数值挂在武器上——
建造枪是 BuildWeapon，修复枪是带 repairTool 标记的武器（灾星那门 RepairBeamWeapon），
优先级是「武器自填 > 单位整覆盖 > 默认档」：

    UnitTypes.mega.weapons.first().repairToolSpeed = new RepairSpeed(60f, 40f);   // 这把枪每秒 60 结构、40 部件

    UnitTypes.vela.weapons.get(1).repairTool = true;                 // 标成修复枪，不填数值就走默认修复枪档

    UnitTypes.vela.weapons.get(1).repairToolSpeed = new RepairSpeed(){   // 按目标动态算
        @Override public float healthRate(Unit self, Unit target){
            return target != null && target.healthf() < 0.3f ? 80f : 40f;
        }
    };

    UnitTypes.mega.repairSpeed = new RepairSpeed(40f, 30f);          // 实在想整单位统一改，也有这个入口

建造枪额外支持「自动锁定」指令：下达后不必瞄准，会自动挑选范围内的受伤单位。
默认挑绝对血量最少的，也可以换成护甲最高的、或离自己最近的：

    Vars.control.input.orderAutoRepair();                                    // 默认：血量最少
    Vars.control.input.orderAutoRepair(mindustry.components.RepairPriority.highestArmor);
    Vars.control.input.orderAutoRepair(mindustry.components.RepairPriority.nearest);
    Vars.control.input.cancelAutoRepair();                                   // 取消，回到手动瞄准

修复枪（灾星）纯手动瞄准，不带自动锁定；建造枪的单位指令里才有自动锁定。

特殊修复的部件（目前是星辉的能力核心）默认谁都修不了，只能脱战 10 秒自行充能。
要让某类修理者能修，给部件挂一个判定接口：

    new UnitComponent("ability-core", ComponentKind.ability, 50f)
        .special(RepairHandler.regen(10f))
        .repairCheck((repairer, component) -> repairer.type.repairTool);     // 只放行修复枪

如果你自己想加载其他社区 Mod，把它们放进：
    %APPDATA%\Mindustry\mods\
即可，不会和内置的碎星计划冲突。
存档、设置、蓝图、截图都在 %APPDATA%\Mindustry\，卸载游戏不会删除。

【内置 AutoBuild（自动建造）】
随包附带 AutoBuild v1.3.8，首次启动自动释放到 mods 目录，游戏内按 F7 或点
「自动建造」框选区域，即可自动规划采矿场 / 防御工事。
  作者：Maiolao
  版权：Copyright © 2026 Maiolao
  源码：https://github.com/Parallelopiped/Mindustry-Autobuild
  许可证：CC BY-NC-SA 4.0（署名—非商业性使用—相同方式共享）
          全文见 mods 目录的 AutoBuild-LICENSE.txt
  修改：仅做打包格式转换（追加 Android 用的 classes.dex），逻辑未改动。
该模组禁止商业使用；再分发须保留署名与本说明。原作者未参与「碎星计划」。

【内置 Neon（辅助工具箱）】
随包附带 Neon N19（30 合 1：圆盘建造、电网小地图、偷袭小道、建造透视、拼音搜索、
超大截图、物流统计等），首次启动释放到 mods 目录。
  入口：设置 → Neon / 氖（设置面板左侧单独一栏）。模组列表里看不到（作者设定 hidden），属正常。
  作者：DeterMination (BEK)
  源码：https://github.com/DeterMination-Wind/Neon
  许可证：GPL-3.0（全文见 mods 目录的 Neon-LICENSE.txt；改后源码在本仓库 neon-src/）
  修改：新增 30 条模块简介；11 个会改动原版行为的模块首次展开时弹确认框；
       移除 PostHog 使用统计上报。玩法算法未改动。
  与编队系统冲突的 4 个模块（RTS 编队、取消巡逻、锁定攻击、Poly 辅助）会弹警告，
  确认后才展开，建议保持关闭。
  分发方式：按作者要求，只以独立模组形式随包投放，源码不并入游戏本体。

【内置 RecipeBook（配方速查）】
自 v15.0 起已并入本体（内置脚本，不再出现在模组列表里，无需也无法单独禁用）。
在方块/物品的信息面板里点材料图标，即可查看它的获取方式与全部用途配方，
支持原版与多配方模组（如深空）。
  作者：DSH    类型：内置脚本（assets/builtin-scripts/recipebook/main.js）
  兼容性：走内容面板的扩展点挂载，不会顶掉其它模组对信息面板的改动。

【偷袭小道与索敌延迟】
难度面板与自定义规则里原来的「敌方 AI 智能度」三档已删除，同一位置换成
「偷袭小道」开关（默认开）。该功能由内置 Neon 提供，关掉后敌方按原版逻辑行动。

敌方单位的重新索敌间隔在「设置 → Neon → Stealth Path → Unit retarget delay」
里四档循环，只影响敌方，玩家部队保持原版手感：

  无延迟 —— 每 tick 都重新索敌
  超快   —— 空闲 6 tick / 已有目标 12 tick
  快     —— 空闲 24 tick / 已有目标 48 tick
  原版   —— 空闲 40 tick / 已有目标 90 tick（默认）

设置随存档保存，读档后仍然生效。


【两种下载文件的区别】
- Mindustry-ShatteredStar-Windows-x64-Setup.exe：安装版，双击后一路下一步，
  创建桌面/开始菜单快捷方式与卸载程序。
- Mindustry-ShatteredStar-Windows-x64-Portable.zip：绿色版，解压到任意目录，
  双击 Mindustry.exe 即玩，不写注册表，删目录即卸载。
※ 绿色版里 Mindustry.exe、Mindustry.jar、jre\ 必须放在一起，
  不能只拷单个 exe。SHA256SUMS.txt 可用来校验文件完整性。

【启动器参数（命令行）】
Mindustry.exe --console           用 java.exe 启动，控制台可见 JVM 日志
Mindustry.exe --selftest          写出 launcher-selftest.txt（jre / jar 目录 / 完整命令行），不启动游戏
其余参数（如 -width 1280 -height 720 -debug）原样透传给 Mindustry。

【排错】
- 双击没反应：运行 Debug-Console.bat 看日志，或检查 %APPDATA%\Mindustry\last_log.txt。
- 找不到 Java 运行时：jre\bin\javaw.exe 丢失；也可装 Java 17 后设 JAVA_HOME，
  或用环境变量 SS_JAVA 指向任意 javaw.exe。
- 跃迁没反应：确认单位是「星辉 / Flare」；在「设置 → 跃迁」里检查总开关与距离。
- 显卡/OpenGL 问题：Mindustry v8 使用 SDL + OpenGL，可加 -gl 2.1 或 -compatibilityGl。
- 若安装路径含中文导致异常，把游戏放到纯英文路径。
- exe 未签名，首次运行可能被 SmartScreen 拦，点「更多信息 → 仍要运行」。

【开源协议 — 重要】
本包的 Mindustry 游戏本体来自 Anuken/Mindustry v160.7（GPL-3.0）。随包的
LICENSE、NOTICE、SOURCES.md 必须保留。把这个包发给别人时，需要同时提供
对应源码（本仓库即为 Mod 源码，本体源码地址见 SOURCES.md），且不得改成闭源
或限制别人再分发。仅自己本地使用则不产生公开义务。
「Mindustry」名称与商标归原权利人所有；本作品为非官方、非商业的同人衍生作品。
内置的 AutoBuild 为独立第三方组件，按 CC BY-NC-SA 4.0 单独授权（禁止商业使用），
与本体 GPL-3.0 各自独立生效；再分发时其署名与许可文件必须一并保留，
详见包内 NOTICE 与 SOURCES.md。

【自己重新打包】
在装有 gcc-mingw-w64-x86-64、nsis、p7zip-full、Python Pillow、JDK 17 的 Linux 上：
    SS_NO_MOD=1 bash windows/build-exe.sh  # 跃迁已并入原版源码，直接用构建出的 Mindustry.jar
脚本会自动下载缺失的 Windows JRE 17，交叉编译启动器，并打出 exe / zip。
内置模式需先准备好含「碎星计划」源码的 Mindustry.jar（来自本仓库源码构建）。
详见 windows/README.md。本仓库的 .github/workflows/release-windows.yml 就是
在 GitHub Actions 上自动执行同一套脚本并发布 Release。
