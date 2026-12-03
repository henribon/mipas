import { describe, expect, it, vi } from 'vitest';
import { errorDetail, isSessionError } from '@/errors';
import { folderTree, type Folder } from '@/folders';
import { clearDraft, draftPreenchido, loadDraft, saveDraft } from '@/drafts';

describe('isSessionError', () => {
  it('treats HTTP 401 and 403 as an expired session', () => {
    expect(isSessionError({ status: 401 })).toBe(true);
    expect(isSessionError({ status: 403 })).toBe(true);
  });

  it('recognizes the PostgREST and Postgres codes for auth failures', () => {
    ['PGRST301', 'PGRST302', '42501'].forEach(code => {
      expect(isSessionError({ code })).toBe(true);
    });
  });

  it('recognizes auth wording in the message or details', () => {
    expect(isSessionError({ message: 'Invalid JWT' })).toBe(true);
    expect(isSessionError({ message: 'x', details: 'Invalid Refresh Token' })).toBe(true);
    expect(isSessionError({ message: 'User is not authenticated' })).toBe(true);
    expect(isSessionError({ message: 'new row violates row-level security' })).toBe(true);
  });

  it('is false for ordinary failures and for empty values', () => {
    expect(isSessionError({ status: 500, message: 'boom' })).toBe(false);
    expect(isSessionError({ code: '23505' })).toBe(false);
    expect(isSessionError(null)).toBe(false);
    expect(isSessionError(undefined)).toBe(false);
    expect(isSessionError('plain string')).toBe(false);
  });
});

describe('errorDetail', () => {
  it('joins message, details and hint with dashes', () => {
    expect(errorDetail({ message: 'Falhou', details: 'Chave duplicada', hint: 'Tente outra' }))
      .toBe('Falhou — Chave duplicada — Tente outra');
  });

  it('uses error_description when there is no message', () => {
    expect(errorDetail({ error_description: 'Credenciais inválidas' })).toBe('Credenciais inválidas');
  });

  it('appends the error code in parentheses', () => {
    expect(errorDetail({ message: 'Sem permissão', code: '42501' })).toBe('Sem permissão (42501)');
  });

  it('falls back to the stringified value when nothing descriptive is there', () => {
    expect(errorDetail(new Error('solto'))).toBe('solto');
    expect(errorDetail(null)).toBe('null');
    expect(errorDetail({})).toBe('[object Object]');
  });
});

const F = (id: string, parent_id: string | null = null): Folder => ({ id, name: id.toUpperCase(), parent_id });

describe('folderTree', () => {
  const folders = [F('a'), F('b', 'a'), F('c', 'b'), F('d')];
  const lists = [
    { id: 'l1', folder_id: 'a' },
    { id: 'l2', folder_id: 'c' },
    { id: 'l3', folder_id: null },
    { id: 'l4', folder_id: 'gone' },
    { id: 'l5' },
  ];
  const tree = folderTree(folders, lists);

  it('exposes folders by id', () => {
    expect(tree.byId.get('b')?.name).toBe('B');
  });

  it('parentOf returns the parent or null', () => {
    expect(tree.parentOf('c')).toBe('b');
    expect(tree.parentOf('a')).toBeNull();
    expect(tree.parentOf(null)).toBeNull();
    expect(tree.parentOf('unknown')).toBeNull();
  });

  it('folderOf keeps only folders that exist', () => {
    expect(tree.folderOf(lists[0])).toBe('a');
    expect(tree.folderOf(lists[2])).toBeNull();
    expect(tree.folderOf(lists[3])).toBeNull();
    expect(tree.folderOf(lists[4])).toBeNull();
  });

  it('isInside is true for the folder itself and for anything below it', () => {
    expect(tree.isInside('c', 'a')).toBe(true);
    expect(tree.isInside('a', 'a')).toBe(true);
    expect(tree.isInside('d', 'a')).toBe(false);
    expect(tree.isInside(null, 'a')).toBe(false);
  });

  it('childFolders and childLists list the direct children of a level', () => {
    expect(tree.childFolders(null).map(f => f.id)).toEqual(['a', 'd']);
    expect(tree.childFolders('a').map(f => f.id)).toEqual(['b']);
    expect(tree.childLists('a').map(l => l.id)).toEqual(['l1']);
    expect(tree.childLists(null).map(l => l.id)).toEqual(['l3', 'l4', 'l5']);
  });

  it('listsInside and foldersInside cover the whole subtree', () => {
    expect(tree.listsInside('a').map(l => l.id)).toEqual(['l1', 'l2']);
    expect(tree.foldersInside('a').map(f => f.id)).toEqual(['b', 'c']);
    expect(tree.foldersInside('c')).toEqual([]);
  });

  it('path goes from the top level down to the folder', () => {
    expect(tree.path('c').map(f => f.id)).toEqual(['a', 'b', 'c']);
    expect(tree.path(null)).toEqual([]);
    expect(tree.path('nope')).toEqual([]);
  });

  it('flat lists every folder with its depth, parents first', () => {
    expect(tree.flat().map(({ folder, depth }) => [folder.id, depth])).toEqual([
      ['a', 0], ['b', 1], ['c', 2], ['d', 0],
    ]);
  });

  it('a folder whose parent is gone shows at the top level', () => {
    const t = folderTree([F('x', 'missing')], []);
    expect(t.parentOf('x')).toBeNull();
    expect(t.childFolders(null).map(f => f.id)).toEqual(['x']);
  });

  it('a loop of parents is shown at the top level, both folders', () => {
    const loop = folderTree([F('p', 'q'), F('q', 'p')], []);
    expect(loop.parentOf('p')).toBeNull();
    expect(loop.parentOf('q')).toBeNull();
    expect(loop.path('p').map(f => f.id)).toEqual(['p']);
    expect(loop.flat().map(({ folder }) => folder.id).sort()).toEqual(['p', 'q']);
  });

  it('a folder that is its own parent is treated as top level', () => {
    const self = folderTree([F('s', 's')], []);
    expect(self.parentOf('s')).toBeNull();
    expect(self.flat().map(({ folder }) => folder.id)).toEqual(['s']);
  });

  it('a cache of parents reuses earlier answers', () => {
    expect(tree.parentOf('c')).toBe('b');
    expect(tree.parentOf('c')).toBe('b');
  });

  it('a folder that hangs off a loop keeps its parent, but the loop members do not', () => {
    const loopy = folderTree([F('m', 'n'), F('n', 'o'), F('o', 'n')], []);
    expect(loopy.parentOf('m')).toBe('n');
    expect(loopy.parentOf('n')).toBeNull();
    expect(loopy.parentOf('o')).toBeNull();
  });
});

describe('draftPreenchido', () => {
  it('is false for no draft', () => {
    expect(draftPreenchido(null)).toBe(false);
    expect(draftPreenchido(undefined)).toBe(false);
  });

  it('is true when a photo is attached', () => {
    expect(draftPreenchido({ photos: [{}] })).toBe(true);
  });

  it('is true when any field has visible text', () => {
    expect(draftPreenchido({ name: 'Bar' })).toBe(true);
    expect(draftPreenchido({ rating: 8 })).toBe(true);
    expect(draftPreenchido({ note: 'vale' })).toBe(true);
  });

  it('ignores whitespace and markup-only fields', () => {
    expect(draftPreenchido({ name: '   ', description: '<p> </p>', category: null, photos: [] })).toBe(false);
  });
});

describe('loadDraft', () => {
  it('returns null when nothing is saved', () => {
    expect(loadDraft('place')).toBeNull();
  });

  it('returns null for corrupt or non-object data', () => {
    localStorage.setItem('mipas-draft-place', '{bad');
    expect(loadDraft('place')).toBeNull();
    localStorage.setItem('mipas-draft-place', 'null');
    expect(loadDraft('place')).toBeNull();
    localStorage.setItem('mipas-draft-place', '"texto"');
    expect(loadDraft('place')).toBeNull();
  });

  it('restores a place draft without photos, since files cannot be saved', () => {
    localStorage.setItem('mipas-draft-place', JSON.stringify({ name: 'Bar', address: 'Rua 1', photos: [{ x: 1 }] }));
    expect(loadDraft('place')).toEqual({ name: 'Bar', address: 'Rua 1', photos: [] });
  });

  it('needs an address to restore a wish draft', () => {
    localStorage.setItem('mipas-draft-wish', JSON.stringify({ name: 'Sem endereço' }));
    expect(loadDraft('wish')).toBeNull();
    localStorage.setItem('mipas-draft-wish', JSON.stringify({ name: 'Com', address: 'Praça 2' }));
    expect(loadDraft('wish')).toEqual({ name: 'Com', address: 'Praça 2' });
  });

  it('a place draft does not need an address', () => {
    localStorage.setItem('mipas-draft-place', JSON.stringify({ name: 'Solto' }));
    expect(loadDraft('place')).toEqual({ name: 'Solto', photos: [] });
  });
});

describe('saveDraft and clearDraft', () => {
  it('saves the draft without its photos', () => {
    saveDraft('place', { name: 'Bar', photos: [{ file: 'x' }] });
    expect(JSON.parse(localStorage.getItem('mipas-draft-place')!)).toEqual({ name: 'Bar' });
  });

  it('ignores a storage that refuses the write', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
    expect(() => saveDraft('wish', { name: 'x', photos: [] })).not.toThrow();
  });

  it('clearDraft removes the saved draft', () => {
    saveDraft('wish', { name: 'x', photos: [], address: 'a' });
    clearDraft('wish');
    expect(localStorage.getItem('mipas-draft-wish')).toBeNull();
  });

  it('clearDraft ignores a storage that refuses the removal', () => {
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new Error('blocked'); });
    expect(() => clearDraft('place')).not.toThrow();
  });
});
