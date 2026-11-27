@echo off
setlocal EnableDelayedExpansion

call "%~dp0..\\common\\batchConfig.bat" material
if errorlevel 1 exit /b !ERRORLEVEL!

echo Current Directory: %APP_BASE_PATH%
echo PLAYWRIGHT_DIR is set to: %PLAYWRIGHT_DIR%
echo NODE_DIR is set to: %NODE_DIR%

echo.
echo MATERIAL FTO Report Automation Script
call "%LOGGER_BAT%" logger.info "Starting MATERIAL FTO Report Automation Script (base path: %APP_BASE_PATH%)"

echo ==================================================
echo Step-1: Create FTO_Report.xlsx by block name
echo ==================================================
echo.
call "%LOGGER_BAT%" logger.info "Step-1 started: Downloading FTO report Excel by block name (blockdata.spec.js)"

:: Use --% to disable cmd.exe parsing so the quoted grep pattern is preserved accurately
call npx playwright test tests/material/blockdata.spec.js --% --grep "Download FTO Report for block" --reporter=line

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
echo Step-3: Fetch ML details from FTO Link and update MaterialList_FTO_Report.json
echo ==================================================
echo.
call "%LOGGER_BAT%" logger.info "Step-3 started: Fetching material list details from FTO links (materialList.spec.js)"

call npx playwright test tests/material/materialList.spec.js --% --grep "Fetch Material List Details Name from FTO links" --reporter=line

if errorlevel 1 (
    echo.
    echo Step-3 FAILED.
    call "%LOGGER_BAT%" logger.error "Step-3 failed while fetching material list details from FTO links (exit code !ERRORLEVEL!)"
    exit /b !ERRORLEVEL!
)

call "%LOGGER_BAT%" logger.info "Step-3 completed: Material list details updated"

@REM Commented this part intentionally
@REM echo.
@REM echo ==================================================
@REM echo Step-4: Merge files and create MaterialList_FTO_Report_with_ML.xlsx
@REM echo ==================================================
@REM echo.
@REM
@REM pushd "%NODE_DIR%"
@REM call node mergeMldetailsInFto.js
@REM popd
@REM
@REM if errorlevel 1 (
@REM     echo.
@REM     echo Step-4 FAILED.
@REM     exit /b !ERRORLEVEL!
@REM )

echo.
echo ==================================================
echo Step-4: Generate Financial Release files and create MaterialList_FTO_Report_with_ML.xlsx
echo ==================================================
echo.
call "%LOGGER_BAT%" logger.info "Step-4 started: Downloading financial release report by block (financialRelease.spec.js)"

call npx playwright test tests/material/financialRelease.spec.js --% --grep "Download Financial Release Report for block" --reporter=line

if errorlevel 1 (
    echo.
    echo Step-4 FAILED.
    call "%LOGGER_BAT%" logger.error "Step-4 failed while downloading financial release report (exit code !ERRORLEVEL!)"
    exit /b !ERRORLEVEL!
)

call "%LOGGER_BAT%" logger.info "Step-4 completed: Financial release report downloaded"

echo.
echo ==================================================
echo Step-5: Match voucher numbers and update panchayat names in MaterialList_FTO_Report_With_Details.json
echo ==================================================
echo.
call "%LOGGER_BAT%" logger.info "Step-5 started: Merging financial release and FTO data into final report (generateFinalReport.js)"

pushd "%NODE_DIR%"
call node generateFinalReport.js
popd

if errorlevel 1 (
    echo.
    echo Step-5 FAILED.
    call "%LOGGER_BAT%" logger.error "Step-5 failed while generating final report (exit code !ERRORLEVEL!)"
    exit /b !ERRORLEVEL!
)

call "%LOGGER_BAT%" logger.info "Step-5 completed: Final report generated"
call "%LOGGER_BAT%" logger.info "MATERIAL FTO Report Automation Script completed successfully"