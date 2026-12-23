Unicode True
Name "OmniAI"
OutFile "OmniAI-Setup-x64.exe"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Programs\OmniAI"
Icon "src-tauri/icons/icon.ico"
SetCompressor /SOLID lzma
Page directory
Page instfiles
AutoCloseWindow true
UninstPage uninstConfirm
UninstPage instfiles
AutoCloseWindow true
Section "OmniAI"
 SetOutPath "$INSTDIR"
 File "src-tauri/target/x86_64-pc-windows-gnu/release/omniai.exe"
 IfFileExists "$INSTDIR\omniai.exe" +2
 Abort "Installation failed. Close OmniAI and try again."
 WriteUninstaller "$INSTDIR\Uninstall.exe"
 CreateShortcut "$DESKTOP\OmniAI.lnk" "$INSTDIR\omniai.exe"
 CreateShortcut "$SMPROGRAMS\OmniAI.lnk" "$INSTDIR\omniai.exe"
 WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\OmniAI" "DisplayName" "OmniAI"
 WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\OmniAI" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd
Section "Uninstall"
 Delete "$DESKTOP\OmniAI.lnk"
 Delete "$SMPROGRAMS\OmniAI.lnk"
 Delete "$INSTDIR\omniai.exe"
 Delete "$INSTDIR\Uninstall.exe"
 DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\OmniAI"
 RMDir "$INSTDIR"
SectionEnd

Function .onInstSuccess
 IfSilent done
 Exec '"$INSTDIR\omniai.exe"'
 done:
FunctionEnd
