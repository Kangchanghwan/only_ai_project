import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'
import i18n from '../../i18n/index.js'
import PcBottomBar from './PcBottomBar.vue'
import ConfirmSheet from '../mobile/ConfirmSheet.vue'
import { RECEIVE_FOLDER_KEY } from '../../utils/receiveFolderContext'

const mk = (props = {}, provide = {}) => mount(PcBottomBar, { props: { total: 4, downloadCount: 3, ...props }, global: { plugins: [i18n], provide } })
const folder = (over = {}) => ({ usable: true, available: ref(true), state: ref('idle'), done: ref(0), failed: ref(0), start() {}, stop() {}, ...over })

describe('PcBottomBar', () => {
  it('평소: 전체 선택 · 모두 받기 · 모두 삭제 (자동 저장은 autoOn 일 때만)', () => {
    const w = mk()
    expect(w.findAll('.dc-btn')).toHaveLength(3)
    expect(w.find('[data-testid="dc-auto-save"]').exists()).toBe(false)
    expect(w.get('[data-testid="dc-clear-all"]').text()).toBe('모두 삭제')
  })
  it('자동 저장은 폴더 저장이 가능할 때만 칸이 생긴다', () => {
    const w = mk({}, { [RECEIVE_FOLDER_KEY]: folder() })
    expect(w.find('[data-testid="dc-auto-save"]').exists()).toBe(true)
    expect(w.findAll('.dc-btn')).toHaveLength(4)
  })
  it('방(privateMode)이면 모두 삭제가 숨겨진다', () => {
    const w = mk({ privateMode: true })
    expect(w.find('[data-testid="dc-clear-all"]').exists()).toBe(false)
    expect(w.findAll('.dc-btn')).toHaveLength(2)
  })
  it('선택 중: 4칸 (전체 선택 n/N · 받기 n · 삭제 n · 선택 해제), 자동 저장·모두 삭제는 숨김', async () => {
    const w = mk({ selecting: true, selectedTotal: 2, selectableTotal: 4, downloadCount: 1 }, { [RECEIVE_FOLDER_KEY]: folder() })
    expect(w.findAll('.dc-btn')).toHaveLength(4)
    expect(w.get('[data-testid="select-all"] [data-testid="dc-badge"]').text()).toBe('2/4')
    await w.get('[data-testid="bar-release"]').trigger('click')
    expect(w.emitted('release')).toHaveLength(1)
    await w.get('[data-testid="delete-selected"]').trigger('click')
    expect(w.emitted('delete-selected')).toHaveLength(1)
    await w.get('[data-testid="bar-download"]').trigger('click')
    expect(w.emitted('download')).toHaveLength(1)
  })
})

describe('ConfirmSheet 선택지(파일만 / 텍스트까지)', () => {
  const choices = [{ value: 'files', label: '파일만' }, { value: 'texts', label: '텍스트까지', title: '다 지울까요?', body: '텍스트도' }]
  it('기본은 첫 칸, 고르면 제목·설명이 바뀌고 확인에 값이 실린다', async () => {
    const w = mount(ConfirmSheet, { props: { open: true, title: '파일 삭제', body: '파일만', okLabel: '삭제', cancelLabel: '취소', choices }, global: { plugins: [i18n] }, attachTo: document.body })
    expect(document.querySelector('[data-testid="confirm-choice-files"]').getAttribute('aria-checked')).toBe('true')
    document.querySelector('[data-testid="confirm-choice-texts"]').click(); await w.vm.$nextTick()
    expect(document.querySelector('[data-testid="confirm-title"]').textContent).toBe('다 지울까요?')
    document.querySelector('[data-testid="confirm-ok"]').click()
    expect(w.emitted('ok')[0]).toEqual(['texts'])
    w.unmount()
  })
  it('선택지가 없으면 칸이 안 그려진다', () => {
    const w = mount(ConfirmSheet, { props: { open: true, title: 't', body: 'b' }, global: { plugins: [i18n] }, attachTo: document.body })
    expect(document.querySelector('[data-testid="confirm-choices"]')).toBeNull()
    w.unmount()
  })
})
