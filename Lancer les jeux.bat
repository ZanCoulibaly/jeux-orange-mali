@echo off
rem Test local avec l emulateur Firebase (aucune donnee envoyee en ligne)
cd /d "%~dp0"
set SITE_URL=http://localhost:5000
node build.js || goto :eof
start "" http://localhost:5000/memoire
rem firebase-tools 13 : compatible Java 11 a 17 (les versions recentes exigent Java 21)
call npx -y firebase-tools@13.35.1 emulators:start --project jeux-orange-mali --import=./emulator-data --export-on-exit
pause
