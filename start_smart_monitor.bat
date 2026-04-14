@echo off
title Smart V3 Liquidity Monitor - Auto Fee Collection + Smart Re-Minting
echo.
echo ========================================
echo  SMART V3 LIQUIDITY MONITOR
echo  Auto Fee Collection + Smart Re-Minting
echo ========================================
echo.
echo  Features:
echo  - Auto-collects fees from OOR positions
echo  - Only re-mints when profitable ($3+ fees)
echo  - Checks market conditions (gas, volatility)
echo  - Timing rules (max 3/day, 4+ hours apart)
echo  - Prevents blind re-minting
echo.
echo  Starting monitor...
echo.

node simple_monitor.js

echo.
echo Monitor stopped. Press any key to exit...
pause > nul
