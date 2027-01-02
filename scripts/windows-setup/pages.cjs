'use strict';

// Keep the offline update UI separate from the new-install path. The helper
// accepts no paths and never receives commands from an older registration.
function pages({ product, fields, quote, helper, shortcut }) {
  const errors = {
    20: 'This installation is newer, incomplete, or unrecognized. Use Setup for the installed version or a newer supported release. Your files have not been replaced.',
    22: 'An installed program file is different, missing, or unexpected. Leave the data folder in place and check the program folder before retrying.',
    23: 'A Start menu shortcut conflicts with this update. Move the conflicting shortcut and retry. Setup will not replace an unrelated shortcut.',
    24: 'Setup cannot safely access the installation or a linked folder. Run Setup as the user who installed FFmpeg Encoder and check folder permissions.',
    25: 'An earlier update needs recovery. Keep the application, data and .update folders together. Close FFmpeg Encoder and run the same update again. If this repeats, contact support.',
    26: 'Setup could not prepare the update. Check free space and access to the temporary folder, then retry. Windows .NET Framework 4.x is required.',
    27: 'The update could not finish. Your previous installation was restored. Close FFmpeg Encoder, check disk space and retry.',
    28: 'The new application is in place but final verification or cleanup needs attention. Close FFmpeg Encoder and run this same update again.',
  };
  return {
    declarations: [
      '!include "nsDialogs.nsh"', 'Var Upgrading', 'Var Payload', 'Var PreviousName',
      'InstallButtonText "&Update"', 'Page custom ShowUpdate',
    ],
    functions: [
      'Function UpdateError',
      ...Object.entries(errors).flatMap(([code, message]) => [
        '  StrCmp $0 ' + code + ' 0 +4', '  SetErrorLevel ' + code,
        '  MessageBox MB_OK|MB_ICONSTOP ' + quote(message) + ' /SD IDOK', '  Abort',
      ]),
      '  SetErrorLevel 26', '  MessageBox MB_OK|MB_ICONSTOP ' + quote(errors[26]) + ' /SD IDOK', '  Abort',
      'FunctionEnd',
      'Function CheckResult',
      '  StrCmp $0 21 0 done',
      '  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "FFmpeg Encoder or another program is using an application file. Finish any active jobs, close the app, then choose Retry. Your settings and history will stay in place." /SD IDCANCEL IDRETRY done',
      '  SetErrorLevel 21', '  Abort', '  done:', 'FunctionEnd',
      'Function ShowUpdate',
      '  StrCmp $Upgrading 1 +2', '  Abort',
      '  nsDialogs::Create 1018', '  Pop $0', '  StrCmp $0 error failed',
      '  ${NSD_CreateLabel} 0 3u 100% 18u "Update to ' + product + '?"', '  Pop $0',
      '  ${NSD_CreateLabel} 0 28u 100% 20u "$PreviousName"', '  Pop $0',
      '  ${NSD_CreateLabel} 0 55u 100% 30u "Setup will update the app in its current folder. Your settings, history and cached inspections will stay in place."', '  Pop $0',
      '  ${NSD_CreateLabel} 0 94u 100% 28u "Keep FFmpeg Encoder closed until Setup finishes. Choose Cancel to leave everything as it is."', '  Pop $0',
      '  nsDialogs::Show', '  Return', '  failed:', '  StrCpy $0 26', '  Call UpdateError', 'FunctionEnd',
    ],
    detect: [
      '  StrCpy $Upgrading 0', '  StrCpy $Payload "$INSTDIR"',
      '  ReadRegStr $0 ' + fields('InstallState'), '  StrCmp $0 "" 0 check_update',
      '  IfFileExists "$INSTDIR.update\\*" check_update',
    ],
    check: [
      '  check_update:', '  StrCpy $Upgrading 1', '  InitPluginsDir',
      '  StrCpy $Payload "$PLUGINSDIR\\image"', '  ClearErrors',
      '  SetOutPath "$PLUGINSDIR"', '  IfErrors prepare_failed',
      '  File /oname=Upgrade.exe ' + quote(helper), '  IfErrors prepare_failed',
      '  CreateDirectory "$Payload"', '  IfErrors prepare_failed',
      '  WriteUninstaller "$Payload\\Uninstall.exe"', '  IfErrors prepare_failed',
      '  retry:', '  ClearErrors', '  ExecWait \'"$PLUGINSDIR\\Upgrade.exe" check\' $0', '  IfErrors prepare_failed',
      '  Call CheckResult', '  StrCmp $0 21 retry',
      '  StrCmp $0 11 already', '  StrCmp $0 12 interrupted', '  StrCmp $0 10 ready', '  Call UpdateError',
      '  ready:', '  ReadRegStr $1 ' + fields('DisplayName'), '  StrCpy $PreviousName "Currently installed: $1"', '  Return',
      '  interrupted:', '  StrCpy $PreviousName "Setup will recover an interrupted update first."', '  Return',
      '  already:', '  MessageBox MB_OK|MB_ICONINFORMATION "' + product + ' is already installed. No changes are needed." /SD IDOK',
      '  SetErrorLevel 0', '  Quit',
      '  prepare_failed:', '  StrCpy $0 26', '  Call UpdateError',
    ],
    apply: [
      '  update:', '  SetOutPath "$INSTDIR"', '  IfErrors update_failed',
      '  CreateShortCut ' + shortcut, '  IfErrors update_failed',
      '  SetOutPath "$PLUGINSDIR"', '  IfErrors update_failed',
      '  retry:', '  ClearErrors', '  DetailPrint "Verifying program files and updating ' + product + '..."',
      '  ExecWait \'"$PLUGINSDIR\\Upgrade.exe" apply\' $0', '  IfErrors update_failed',
      '  StrCmp $0 0 installed', '  StrCmp $0 11 installed',
      '  Call CheckResult', '  StrCmp $0 21 retry', '  Call UpdateError',
      '  update_failed:', '  StrCpy $0 26', '  Call UpdateError',
    ],
  };
}

module.exports = { pages };
