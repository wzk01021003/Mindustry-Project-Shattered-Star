@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

echo ==========================================
echo   碎星 Mindustry - 桌面版构建
echo ==========================================
echo.

where java >nul 2>nul
if errorlevel 1 (
    echo [错误] 没有找到 java，请安装 JDK 21 并把它加入系统 PATH。
    echo        安装后在新的命令行窗口执行 java -version 应能看到版本号。
    pause
    exit /b 1
)

echo 当前 Java 版本：
java -version
echo.

if not exist "gradlew.bat" (
    echo [错误] 当前目录没有 gradlew.bat。
    echo        请把本文件放到源码根目录（和 gradlew.bat 同一个文件夹）再运行。
    pause
    exit /b 1
)

echo 开始构建，首次运行需要下载依赖，可能比较久...
echo.
call gradlew.bat desktop:dist --console=plain
if errorlevel 1 (
    echo.
    echo [失败] 构建出错，请把上面的红色错误信息发出来。
    pause
    exit /b 1
)

echo.
if exist "desktop\build\libs\Mindustry.jar" (
    echo [成功] 已生成：desktop\build\libs\Mindustry.jar
    for %%A in ("desktop\build\libs\Mindustry.jar") do echo        大小：%%~zA 字节
) else (
    echo [警告] 构建显示成功，但没有找到 Mindustry.jar，请检查 desktop\build\libs 目录。
)
echo.
pause
