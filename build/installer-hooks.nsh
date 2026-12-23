; Extra steps of the installer that `tauri build` makes.

!define RUN_KEY "Software\Microsoft\Windows\CurrentVersion\Run"
!define RUN_NAME "com.voxtidy.desktop"

!macro NSIS_HOOK_PREINSTALL
  ; VoxTidy 1.x used another installer and the same folder. Its settings are kept.
  ${If} ${FileExists} "$LOCALAPPDATA\voxtidy\Update.exe"
    nsExec::Exec '"$SYSDIR\taskkill.exe" /F /IM VoxTidy.exe'
    Pop $0
    Sleep 1000
    ExecWait '"$LOCALAPPDATA\voxtidy\Update.exe" --uninstall -s'
    ; It leaves itself behind, and running it again would remove the new version.
    ${For} $0 1 20
      Delete "$LOCALAPPDATA\voxtidy\Update.exe"
      ${IfNot} ${FileExists} "$LOCALAPPDATA\voxtidy\Update.exe"
        ${Break}
      ${EndIf}
      Sleep 250
    ${Next}
    Delete "$LOCALAPPDATA\voxtidy\.dead"
    SetOutPath $INSTDIR
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ; "Start with Windows" follows the app to its new place.
  ReadRegStr $0 HKCU "${RUN_KEY}" "${RUN_NAME}"
  ${If} $0 != ""
    WriteRegStr HKCU "${RUN_KEY}" "${RUN_NAME}" '"$INSTDIR\${MAINBINARYNAME}.exe"'
  ${EndIf}
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  ${If} $UpdateMode <> 1
    DeleteRegValue HKCU "${RUN_KEY}" "${RUN_NAME}"
  ${EndIf}
!macroend
