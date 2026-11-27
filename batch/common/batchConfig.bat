@echo off
REM ============================================================================
REM Reusable Batch Configuration
REM Usage:
REM   call "%~dp0batchConfig.bat" <type_of_batch>
REM   or set BATCH_TYPE first and call "%~dp0batchConfig.bat"
REM ============================================================================

if not "%~1"=="" (
    set "BATCH_TYPE=%~1"
)

if not defined BATCH_TYPE (
    echo [batchConfig] ERROR: BATCH_TYPE is not provided.
    exit /b 1
)

REM Resolve clean project root
for %%I in ("%~dp0..\..") do set "APP_BASE_PATH=%%~fI"
cd /d "%APP_BASE_PATH%"
set "APP_BASE_PATH=%CD%"

REM Common logger path
set "LOGGER_BAT=%~dp0\batchLogger.bat"

REM Common defaults (overridden per batch type below)
set "PLAYWRIGHT_DIR=%APP_BASE_PATH%\tests\%BATCH_TYPE%"
set "NODE_DIR=%APP_BASE_PATH%\src\%BATCH_TYPE%"

if /I "%BATCH_TYPE%"=="material" (
    set "PLAYWRIGHT_DIR=%APP_BASE_PATH%\tests\material"
    set "NODE_DIR=%APP_BASE_PATH%\src\material"
) else if /I "%BATCH_TYPE%"=="wage" (
    set "PLAYWRIGHT_DIR=%APP_BASE_PATH%\tests\wage"
    set "NODE_DIR=%APP_BASE_PATH%\src\wage"
)

exit /b 0