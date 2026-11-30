/** 버전과, 서버가 기기 종류를 읽는 User-Agent. 리눅스면 "Linux" 로 보이고 브라우저는 알 수 없음으로 남는다 */
export const VERSION = '0.1.1'

export function userAgentOf(platform = process.platform) {
  const os_ = platform === 'darwin' ? 'Macintosh; Intel Mac OS X 10_15' : platform === 'win32' ? 'Windows NT 10.0' : 'X11; Linux x86_64'
  return `Mozilla/5.0 (${os_}) clipshare-cli/${VERSION}`
}
