# 한글 프로그램으로 파일 하나를 열어 다른 형식으로 저장한다.
# 도우미(hwp.rs)가 -EncodedCommand 로 넘겨 실행한다(스크립트 파일 실행 정책에 막히지 않게).
#
# 돌려주는 번호(return): 0 됨 · 2 한글을 못 찾음 · 3 열지 못함 · 4 저장하지 못함 · 5 그 밖의 오류
param([string]$In, [string]$Out, [string]$Fmt)
$ErrorActionPreference = 'Stop'
try {
  $hwp = New-Object -ComObject 'HWPFrame.HwpObject'
} catch {
  [Console]::Error.WriteLine($_.Exception.Message)
  return 2
}
$code = 0
try {
  # 한글 창은 숨긴다. 보안 확인 창이 뜨면 선생님이 '모두 허용' 을 누르면 된다.
  try { $hwp.XHwpWindows.Item(0).Visible = $false } catch {}
  # 한컴 보안 모듈을 깔아 두었다면 파일 접근 확인 창이 뜨지 않는다(없으면 그냥 넘어간다).
  try { [void]$hwp.RegisterModule('FilePathCheckDLL', 'FilePathCheckerModule') } catch {}
  if (-not $hwp.Open($In, '', 'forceopen:true;suspendpassword:true;versionwarning:false')) {
    $code = 3
  } elseif (-not $hwp.SaveAs($Out, $Fmt, '')) {
    $code = 4
  }
} catch {
  [Console]::Error.WriteLine($_.Exception.Message)
  $code = 5
} finally {
  try { [void]$hwp.Clear(1) } catch {}
  try { [void]$hwp.Quit() } catch {}
  try { [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($hwp) } catch {}
}
return $code
