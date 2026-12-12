import { describe, expect, it } from 'vitest';
import { expectRobust } from '../../../tests/helpers/expect-robust.ts';
import { detectSplit, extractHtmlLinks, listConverter, parseUriList, resolvePastedList, splitOnUrls } from './logic.ts';

const run = (input: string, o: Parameters<typeof listConverter>[1] = {}) => listConverter(input, o).text;

describe('listConverter', () => {
  it('detects the separator', () => {
    expect(detectSplit('a\nb')).toBe('newline');
    expect(detectSplit('a, b')).toBe('comma');
    expect(detectSplit('a;b')).toBe('semicolon');
    expect(detectSplit('a\tb')).toBe('tab');
    expect(detectSplit('a b')).toBe('space');
  });

  it('turns a column into a quoted, comma-separated list', () => {
    expect(
      run('apple\nbanana\n\ncherry ', { join: 'comma-space', prefix: "'", suffix: "'", open: '(', close: ')' }),
    ).toBe("('apple', 'banana', 'cherry')");
  });

  it('dedupes, changes case and sorts', () => {
    expect(run('b, a, B, c, a', { dedupe: true, sort: 'asc' })).toBe('a\nb\nB\nc');
    expect(run('b, a, B, c, a', { dedupe: true, caseMode: 'lower', sort: 'desc' })).toBe('c\nb\na');
    expect(run('item10,item2,item1', { sort: 'natural' })).toBe('item1\nitem2\nitem10');
    expect(run('ccc,a,bb', { sort: 'length', join: 'comma' })).toBe('a,bb,ccc');
    expect(run('1,2,3', { sort: 'reverse', join: 'space' })).toBe('3 2 1');
  });

  it('keeps empty items when asked', () => {
    expect(run('a,,b', { removeEmpty: false, join: 'pipe' })).toBe('a||b');
  });

  it('shuffles every item exactly once', () => {
    const items = Array.from({ length: 50 }, (_, i) => String(i));
    const out = run(items.join('\n'), {
      sort: 'shuffle',
      random: (n) => crypto.getRandomValues(new Uint8Array(n)),
    }).split('\n');
    expect([...out].sort()).toEqual([...items].sort());
    expect(out).not.toEqual(items);
  });

  it('splits links where the separator was deleted', () => {
    const stuck = 'https://example.com/ahttps://example.com/bhttp://example.com/c';
    expect(splitOnUrls(stuck)).toEqual(['https://example.com/a', 'https://example.com/b', 'http://example.com/c']);
    expect(run(stuck, { join: 'newline' })).toBe('https://example.com/a\nhttps://example.com/b\nhttp://example.com/c');
    expect(run('HTTPS://Example.com/ahttps://example.com/b', { join: 'newline' })).toBe(
      'HTTPS://Example.com/a\nhttps://example.com/b',
    );
    expect(
      run('https://example.com/ahttps://example.com/b\nhttps://example.com/chttps://example.com/d', {
        join: 'newline',
      }),
    ).toBe('https://example.com/a\nhttps://example.com/b\nhttps://example.com/c\nhttps://example.com/d');
    expect(run('https://example.com/only', { join: 'newline' })).toBe('https://example.com/only');
    expect(run('apple, banana', { join: 'newline' })).toBe('apple\nbanana');
  });

  it('splits on web links even when another separator is present', () => {
    expect(run('https://example.com/a https://example.com/b', { split: 'url', join: 'newline' })).toBe(
      'https://example.com/a\nhttps://example.com/b',
    );
    expect(run('see https://example.com/ahttps://example.com/b', { split: 'url', join: 'newline' })).toBe(
      'see\nhttps://example.com/a\nhttps://example.com/b',
    );
  });

  it('strips trailing %20 and invisible paste artifacts on links in Detect and Web links modes', () => {
    expect(run('https://example.com/a%20https://example.com/b', { join: 'newline' })).toBe(
      'https://example.com/a\nhttps://example.com/b',
    );
    expect(run('https://example.com/a%20%20https://example.com/b%20', { split: 'url', join: 'newline' })).toBe(
      'https://example.com/a\nhttps://example.com/b',
    );
    expect(run('https://example.com/a%20\nhttps://example.com/b%20', { join: 'newline' })).toBe(
      'https://example.com/a\nhttps://example.com/b',
    );
    expect(run('https://example.com/my%20page%20https://example.com/next', { join: 'newline' })).toBe(
      'https://example.com/my%20page\nhttps://example.com/next',
    );
    expect(run('\u200bhttps://example.com/a\ufffc\nhttps://example.com/b\u200b', { join: 'newline' })).toBe(
      'https://example.com/a\nhttps://example.com/b',
    );
    expect(run('https://example.com/a%20', { split: 'auto', trim: false })).toBe('https://example.com/a%20');
    expect(run('foo%20\nbar%20', { join: 'newline' })).toBe('foo%20\nbar%20');
  });

  it('removes all %20 when removeEncodedSpaces is enabled', () => {
    expect(
      run('https://example.com/my%20page\nhttps://example.com/a%20b%20', {
        removeEncodedSpaces: true,
        join: 'newline',
      }),
    ).toBe('https://example.com/mypage\nhttps://example.com/ab');
    expect(
      run('https://example.com/a%20https://example.com/b', {
        split: 'url',
        trim: false,
        removeEncodedSpaces: true,
        join: 'newline',
      }),
    ).toBe('https://example.com/a\nhttps://example.com/b');
    expect(
      run('https://example.com/a\nhttps://example.com/a%20\n%20', {
        split: 'newline',
        dedupe: true,
        removeEncodedSpaces: true,
        join: 'newline',
      }),
    ).toBe('https://example.com/a');
    expect(run('a%201,b%202\nc%203,d%204', { transpose: true, split: 'comma', removeEncodedSpaces: true })).toBe(
      'a1,c3\nb2,d4',
    );
  });

  it('resolves multi-link clipboard payloads from text/uri-list and text/html', () => {
    expect(parseUriList('# comment\r\nhttps://example.com/a\r\n\r\nhttps://example.com/b\r\n')).toEqual([
      'https://example.com/a',
      'https://example.com/b',
    ]);
    // iPhone Chrome Select Tabs -> Share -> Copy: text/plain only has item 0, text/uri-list has all links.
    expect(
      resolvePastedList({
        plain: 'https://example.com/a',
        uriList: 'https://example.com/a\r\nhttps://example.com/b\r\nhttps://example.com/c',
      }),
    ).toBe('https://example.com/a\nhttps://example.com/b\nhttps://example.com/c');
    // iOS Share -> Copy with no text/plain at all.
    expect(resolvePastedList({ plain: '', uriList: 'https://example.com/a' })).toBe('https://example.com/a');
    // Normal multi-line paste where text/plain already has every link: let native paste run.
    expect(
      resolvePastedList({
        plain: 'https://example.com/a\nhttps://example.com/b',
        uriList: 'https://example.com/a\r\nhttps://example.com/b',
      }),
    ).toBeNull();
    expect(
      resolvePastedList({
        plain: 'https://example.com/a https://example.com/b',
        uriList: 'https://example.com/a\r\nhttps://example.com/b',
      }),
    ).toBeNull();
    // Desktop file copy: keep filenames from text/plain.
    expect(
      resolvePastedList({
        plain: 'a.txt\nb.txt',
        uriList: 'file:///a.txt\r\nfile:///b.txt',
      }),
    ).toBeNull();
    // Single link with text label: keep native paste.
    expect(resolvePastedList({ plain: 'Example', uriList: 'https://example.com' })).toBeNull();
    // HTML fallback when text/plain is empty or truncated to one link.
    expect(
      extractHtmlLinks(
        '<a href="https://example.com/a?x=1&amp;y=2">A</a> <a href=\'http://example.com/b\'>B</a> <a href="mailto:test@example.com">Mail</a>',
      ),
    ).toEqual(['https://example.com/a?x=1&y=2', 'http://example.com/b']);
    expect(
      resolvePastedList({
        plain: 'https://example.com/a',
        html: '<a href="https://example.com/a">A</a><a href="https://example.com/b">B</a>',
      }),
    ).toBe('https://example.com/a\nhttps://example.com/b');
    // Rich text paragraph containing links: keep native plain-text paste.
    expect(
      resolvePastedList({
        plain: 'See A and B',
        html: '<p>See <a href="https://example.com/a">A</a> and <a href="https://example.com/b">B</a></p>',
      }),
    ).toBeNull();
  });

  it('truncates each item to a number of characters', () => {
    expect(run('apple\nbanana\n🍒🍒', { truncate: 3 })).toBe('app\nban\n🍒🍒');
    expect(run('abcdef', { truncate: 0, removeEmpty: false })).toBe('');
    expect(run('APPLE,pear', { caseMode: 'lower', truncate: 3, join: 'comma' })).toBe('app,pea');
    expect(() => listConverter('a', { truncate: -1 })).toThrow(/whole number/);
    expect(() => listConverter('a', { truncate: 1.5 })).toThrow(/whole number/);
    expect(() => listConverter('a', { truncate: 100_001 })).toThrow(/100000/);
  });

  it('transposes columns into rows and back', () => {
    const grid = 'a,b,c\nd,e,f';
    expect(run(grid, { transpose: true, split: 'comma' })).toBe('a,d\nb,e\nc,f');
    const once = run(grid, { transpose: true, split: 'comma' });
    expect(run(once, { transpose: true, split: 'comma' })).toBe(grid);
    expect(run('a,b\nc', { transpose: true, split: 'comma' })).toBe('a,c\nb');
    expect(run('a\tb\nc\td', { transpose: true, split: 'tab' })).toBe('a\tc\nb\td');
    expect(run('a,b\nc,d', { transpose: true })).toBe('a,c\nb,d');
    expect(run('abcd,efgh\nijkl,mnop', { transpose: true, split: 'comma', truncate: 3 })).toBe('abc\nefg');
    expect(listConverter('a,b\nc,d', { transpose: true, split: 'comma' }).count).toBe(2);
    expect(run('a,,c\nd,,f', { transpose: true, split: 'comma', removeEmpty: false })).toBe('a,d\n\nc,f');
  });

  it('counts the items', () => {
    expect(listConverter('a\nb\n\nc').count).toBe(3);
  });

  it('survives empty, huge and malformed input', () => {
    expectRobust((s) => listConverter(s, { dedupe: true, sort: 'natural' }), { timeLimitMs: 5000 });
  });
});
