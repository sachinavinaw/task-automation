@echo off
setlocal EnableDelayedExpansion

call "%~dp0..\\common\\batchConfig.bat" semiskilled
if errorlevel 1 exit /b !ERRORLEVEL!

echo Current Directory: %APP_BASE_PATH%
echo PLAYWRIGHT_DIR is set to: %PLAYWRIGHT_DIR%
echo NODE_DIR is set to: %NODE_DIR%

echo.
echo SEMISKILLED FTO Report Automation Script
call "%LOGGER_BAT%" logger.info "Starting SemiSkilled FTO Report Automation Script (base path: %APP_BASE_PATH%)"

echo ==================================================
echo Step-1: Create FTO_Report.xlsx by block name
echo ==================================================
echo.
call "%LOGGER_BAT%" logger.info "Step-1 started: Downloading FTO report Excel by block name (blockdata.spec.js)"

:: Use --% to disable cmd.exe parsing so the quoted grep pattern is preserved accurately
call npx playwright test tests/semiskilled/blockdata.spec.js --% --grep "Download FTO Report for block" --reporter=line

if errorlevel 1 (
    echo.
    echo Step-1 FAILED.
    call "%LOGGER_BAT%" logger.error "Step-1 failed while downloading FTO report Excel (exit code !ERRORLEVEL!)"
    exit /b !ERRORLEVEL!
)

call "%LOGGER_BAT%" logger.info "Step-1 completed: FTO report Excel downloaded"

echo.
echo ==================================================
echo Step-2: Prepare FTO_Report.json from FTO_Report.xlsx
echo ==================================================
echo.
call "%LOGGER_BAT%" logger.info "Step-2 started: Converting FTO report Excel to JSON (ftoExcelToJsonConverter.js)"

pushd "%NODE_DIR%"
call node ftoExcelToJsonConverter.js
popd

if errorlevel 1 (
    echo.
    echo Step-2 FAILED.
    call "%LOGGER_BAT%" logger.error "Step-2 failed while converting FTO Excel to JSON (exit code !ERRORLEVEL!)"
    exit /b !ERRORLEVEL!
)

call "%LOGGER_BAT%" logger.info "Step-2 completed: FTO_Report.json generated"


echo.
echo ==================================================
echo Step-3: Download workers list for block
echo ==================================================
echo.
call "%LOGGER_BAT%" logger.info "Step-3 started: Downloading Workers Details Excel by block name (panchayats.spec.js)"

:: Use --% to disable cmd.exe parsing so the quoted grep pattern is preserved accurately
call npx playwright test tests/semiskilled/panchayats.spec.js --% --grep "Download workers details" --reporter=line

if errorlevel 1 (
    echo.
    echo Step-1 FAILED.
    call "%LOGGER_BAT%" logger.error "Step-3 failed while downloading Workers Details Excel (exit code !ERRORLEVEL!)"
    exit /b !ERRORLEVEL!
)

call "%LOGGER_BAT%" logger.info "Step-3 completed: Workers Details Excel downloaded"

echo.
echo ==================================================
echo [SEMISKILLED] ALL STEPS COMPLETED SUCCESSFULLY
echo ==================================================
call "%LOGGER_BAT%" logger.info "SEMISKILLED FTO Report Automation Script completed successfully"

exit /b 0