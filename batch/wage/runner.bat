@echo off
setlocal EnableDelayedExpansion

call "%~dp0..\\common\\batchConfig.bat" wage
if errorlevel 1 exit /b !ERRORLEVEL!

echo Current Directory: %APP_BASE_PATH%
echo PLAYWRIGHT_DIR is set to: %PLAYWRIGHT_DIR%
echo NODE_DIR is set to: %NODE_DIR%

echo.
echo WAGE FTO Report Automation Script
call "%LOGGER_BAT%" logger.info "Starting WAGE FTO Report Automation Script (base path: %APP_BASE_PATH%)"

echo ==================================================
echo Step-1: Create FTO_Report.xlsx by block name
echo ==================================================
echo.
call "%LOGGER_BAT%" logger.info "Step-1 started: Downloading FTO report Excel by block name (blockdata.spec.js)"

:: Use --% to disable cmd.exe parsing so the quoted grep pattern is preserved accurately
call npx playwright test tests/wage/blockdata.spec.js --% --grep "Download FTO Report for block" --reporter=line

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
echo Step-3: Get Panchayat Name details and create FTO_Report_With_Panchayat.json
echo ==================================================
echo.
call "%LOGGER_BAT%" logger.info "Step-3 started: Fetching Panchayat names from FTO links (panchayat.spec.js)"

call npx playwright test tests/wage/panchayat.spec.js --% --grep "Fetch Panchayat Name from FTO links" --reporter=line

if errorlevel 1 (
    echo.
    echo Step-3 FAILED.
    call "%LOGGER_BAT%" logger.error "Step-3 failed while fetching Panchayat names from FTO links (exit code !ERRORLEVEL!)"
    exit /b !ERRORLEVEL!
)

call "%LOGGER_BAT%" logger.info "Step-3 completed: Panchayat names updated"

echo.
echo ==================================================
echo Step-4: Merge files and create FTO_Report_With_Panchayat.xlsx
echo ==================================================
echo.
call "%LOGGER_BAT%" logger.info "Step-4 started: Merging files into final WAGE report (generateFinalReport.js)"

pushd "%NODE_DIR%"
call node generateFinalReport.js
popd

if errorlevel 1 (
    echo.
    echo Step-4 FAILED.
    call "%LOGGER_BAT%" logger.error "Step-4 failed while generating final WAGE report (exit code !ERRORLEVEL!)"
    exit /b !ERRORLEVEL!
)

call "%LOGGER_BAT%" logger.info "Step-4 completed: Final WAGE report generated"

echo.
echo ==================================================
echo [WAGE] ALL STEPS COMPLETED SUCCESSFULLY
echo ==================================================
call "%LOGGER_BAT%" logger.info "WAGE FTO Report Automation Script completed successfully"

exit /b 0