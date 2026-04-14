@echo off
title Emergency V3 Monitor - OOR Protection
echo.
echo ========================================
echo  EMERGENCY V3 LIQUIDITY MONITOR
echo  OOR Protection + Loss Prevention
echo ========================================
echo.
echo  Features:
echo  - 1-minute monitoring intervals
echo  - Immediate fee collection on OOR
echo  - Emergency liquidity removal
echo  - Auto-position creation
echo  - Loss prevention enabled
echo.
echo  Starting emergency monitor...
echo.

node continuous_emergency_monitor.js

echo.
echo Emergency monitor stopped. Press any key to exit...
pause > nul
