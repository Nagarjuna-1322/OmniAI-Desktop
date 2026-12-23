Unicode True
Name "OmniAI"
OutFile "OmniAI-Setup-x64.exe"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Programs\OmniAI"
Icon "src-tauri/icons/icon.ico"
SetCompressor /SOLID lzma
Page directory
Page instfiles
UninstPage uninstConfirm
UninstPage instfiles
Section "OmniAI"
 SetOutPath "$INSTDIR"
 File "src-tauri/target/x86_64-pc-windows-gnu/release/omniai.exe"
 WriteUninstaller "$INSTDIR\Uninstall.exe"
 CreateShortcut "$SMPROGRAMS\OmniAI.lnk" "$INSTDIR\omniai.exe"
 WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\OmniAI" "DisplayName" "OmniAI"
 WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\OmniAI" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd
Section "Uninstall"
 Delete "$SMPROGRAMS\OmniAI.lnk"
 Delete "$INSTDIR\omniai.exe"
 Delete "$INSTDIR\Uninstall.exe"
 DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\OmniAI"
 RMDir "$INSTDIR"
SectionEnd
