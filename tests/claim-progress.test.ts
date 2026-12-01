// @vitest-environment jsdom
import React from 'react';
import {afterEach, expect, it, vi} from 'vitest';
import {cleanup, render, screen, act} from '@testing-library/react';
import ClaimProgress from '../src/components/ClaimProgress';
afterEach(()=>{cleanup();vi.useRealTimers()});
it('separates submission, broadcast and confirmed receipt without claiming early success',()=>{
 const {rerender}=render(React.createElement(ClaimProgress, {lang: 'en', stage: 'pending'}));
 expect(screen.getByRole('status').textContent).toContain('Submitting your request');
 expect(screen.queryByRole('link')).toBeNull();
 rerender(React.createElement(ClaimProgress, {lang: 'en', stage: 'pending', hash: '0x'+'1'.repeat(64)}));
 expect(screen.getByRole('status').textContent).toContain('Transaction sent');
 expect(screen.getByRole('link').getAttribute('href')).toContain('https://bscscan.com/tx/0x');
 expect(screen.queryByText('GOTCAR received')).toBeNull();
 rerender(React.createElement(ClaimProgress, {lang: 'en', stage: 'success', received: '3,000,000'}));
 expect(screen.getByRole('status').textContent).toContain('GOTCAR received');
 expect(screen.getByText('3,000,000 GOTCAR')).toBeTruthy();
});
it('keeps delayed wallet prompts visible and distinguishes errors',()=>{
 vi.useFakeTimers();
 const {rerender}=render(React.createElement(ClaimProgress, {lang: 'ko', stage: 'signature'}));
 expect(screen.getByRole('status').textContent).toContain('지갑에서 서명해주세요');
 act(()=>vi.advanceTimersByTime(20000));
 expect(screen.getByText('응답을 기다리고 있습니다. 버튼을 다시 누르지 않아도 됩니다.')).toBeTruthy();
 rerender(React.createElement(ClaimProgress, {lang: 'ko', stage: 'error', error: '요청이 취소되었습니다.'}));
 expect(screen.getByRole('alert').textContent).toContain('요청이 취소되었습니다.');
 expect(screen.queryByText('GOTCAR를 받았습니다')).toBeNull();
});
it.each(['en','ko','zh-TW','zh-CN','ja'] as const)('shows five named steps in %s',lang=>{
 render(React.createElement(ClaimProgress, {lang: lang, stage: 'checking'}));
 expect(screen.getAllByRole('listitem')).toHaveLength(5);
 expect(screen.getByRole('status').textContent!.length).toBeGreaterThan(10);
});

