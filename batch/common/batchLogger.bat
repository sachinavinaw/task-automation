@echo off
setlocal EnableDelayedExpansion

REM ============================================================================
REM Reusable Batch Logger with logger.<level> subcommands
REM Supports:
REM   1) call batchLogger.bat <type_of_batch> logger.info "Message..."
REM   2) call batchLogger.bat logger.info "Message..." (uses %BATCH_TYPE%)
REM ============================================================================

if "%~1"=="" (
    echo [batchLogger] ERROR: Missing arguments.
    exit /b 1
)

set "_first=%~1"
if /I "%_first:~0,7%"=="logger." (
    if not defined BATCH_TYPE (
        echo [batchLogger] ERROR: BATCH_TYPE is not set.
        exit /b 1
    )
    set "TYPE_OF_BATCH=%BATCH_TYPE%"
    set "METHOD=%~1"
    set "MSG_START=2"
) else (
    if "%~2"=="" (
        echo [batchLogger] ERROR: Missing logger method ^(e.g. logger.info, logger.error^).
        exit /b 1
    )
    set "TYPE_OF_BATCH=%~1"
    set "METHOD=%~2"
    set "MSG_START=3"
)

set "TYPE_OF_BATCH=%TYPE_OF_BATCH: =_%"
set "LOG_LEVEL=INFO"

if /I "%METHOD%"=="logger.info" (
    set "LOG_LEVEL=INFO"
) else if /I "%METHOD%"=="logger.error" (
    set "LOG_LEVEL=ERROR"
) else if /I "%METHOD%"=="logger.warn" (
    set "LOG_LEVEL=WARN"
) else if /I "%METHOD%"=="logger.warning" (
    set "LOG_LEVEL=WARN"
) else if /I "%METHOD%"=="logger.debug" (
    set "LOG_LEVEL=DEBUG"
) else (
    echo [batchLogger] ERROR: Unknown logger method "%METHOD%". Use logger.info, logger.warn, logger.error, or logger.debug.
    exit /b 1
)

REM Collect remaining arguments as the log message
set "LOG_MSG="
set /a "_idx=0"
for %%A in (%*) do (
    set /a "_idx+=1"
    if !_idx! GEQ %MSG_START% (
        set "_part=%%~A"
        if defined LOG_MSG (
            set "LOG_MSG=!LOG_MSG! !_part!"
        ) else (
            set "LOG_MSG=!_part!"
        )
    )
)

if not defined LOG_MSG (
    echo [batchLogger] ERROR: Missing log message.
    exit /b 1
)

REM Configurable project root and base logs directory
if defined LOG_PROJECT_ROOT (
    set "PROJECT_ROOT=%LOG_PROJECT_ROOT%"
) else (
    for %%I in ("%~dp0..\..") do set "PROJECT_ROOT=%%~fI"
)

if defined LOG_BASE_DIR (
    set "BASE_LOGS_DIR=%LOG_BASE_DIR%"
) else (
    set "BASE_LOGS_DIR=%PROJECT_ROOT%\logs"
)

REM Get YYYYMMDD date stamp and YYYY-MM-DD HH:mm:ss.fff +zzzz timestamp
for /f "usebackq tokens=1,2 delims=|" %%D in (`
    powershell -NoProfile -Command "$now = Get-Date; $tz = $now.ToString('zzz').Replace(':', ''); $ts = '{0:yyyy-MM-dd} {1:D2}:{2:D2}:{3:D2}.{4:D3} {5}' -f $now, $now.Hour, $now.Minute, $now.Second, $now.Millisecond, $tz; '{0}|{1}' -f $now.ToString('yyyyMMdd'), $ts"
`) do (
    set "DATE_STAMP=%%D"
    set "TIME_STAMP=%%E"
)

set "LOG_DIR=%BASE_LOGS_DIR%\batch\%TYPE_OF_BATCH%"
set "LOG_FILE=%LOG_DIR%\batch-%DATE_STAMP%.log"

REM Check and create directory and log file if not exists
if not exist "%LOG_DIR%" (
    mkdir "%LOG_DIR%" >nul 2>&1
    if errorlevel 1 (
        echo [batchLogger] ERROR: Unable to create directory "%LOG_DIR%".
        exit /b 1
    )
)

if not exist "%LOG_FILE%" (
    type nul > "%LOG_FILE%"
    if errorlevel 1 (
        echo [batchLogger] ERROR: Unable to create log file "%LOG_FILE%".
        exit /b 1
    )
)

set "FORMATTED_LINE=[%TIME_STAMP%] [%TYPE_OF_BATCH%] [%LOG_LEVEL%] %LOG_MSG%"

>> "%LOG_FILE%" echo(!FORMATTED_LINE!

if not "%LOG_CONSOLE%"=="0" (
    if /I "%LOG_LEVEL%"=="ERROR" (
        >&2 echo(!FORMATTED_LINE!
    ) else (
        echo(!FORMATTED_LINE!
    )
)

endlocal & exit /b 0