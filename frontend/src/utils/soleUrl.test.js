import { describe, it, expect } from 'vitest'
import { soleUrl } from './soleUrl'

describe('soleUrl', () => {
  it.each([
    ['https://www.clipboardapp.org', 'https://www.clipboardapp.org/'],
    ['  http://192.168.0.10:8080/a?b=1#c \n', 'http://192.168.0.10:8080/a?b=1#c'],
    ['HTTPS://Example.com/한글', 'https://example.com/%ED%95%9C%EA%B8%80'],
    ['https://example.com/@user', 'https://example.com/@user']
  ])('%s 은 연다', (text, href) => expect(soleUrl(text)).toBe(href))

  it.each([
    '', '   ', null, undefined, 42, '안녕하세요', 'www.example.com', '여기 봐 https://a.com', 'https://a.com https://b.com', 'https://a.com\nhttps://b.com',
    'javascript:alert(1)', 'data:text/html,x', 'intent://x#Intent;end', 'ftp://a.com', 'file:///etc/passwd', 'https://', 'http://',
    'https://bank.com@evil.com', 'https://user:pw@evil.com', 'https://@evil.com', 'https:\\\\user@evil.com', 'https://evil.com\\@bank.com',
    'https://a.com/\u202egnp.exe', 'https://a\u200b.com', 'https://a.com/' + 'x'.repeat(2100)
  ])('%s 은 열지 않는다', (text) => expect(soleUrl(text)).toBeNull())
})
