@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

set "JAR=%~dp0Mindustry.jar"
if not exist "%JAR%" (
    set "JAR=%~dp0desktop\build\libs\Mindustry.jar"
)

if not exist "%JAR%" (
    echo [错误] 找不到 Mindustry.jar
    echo        请把本文件放在 Mindustry.jar 旁边，
    echo        或放在源码根目录（会读取 desktop\build\libs\Mindustry.jar）。
    pause
    exit /b 1
)

echo 启动：%JAR%
start "" javaw -Xms512m -Xmx2g -jar "%JAR%"
exit /b 0
