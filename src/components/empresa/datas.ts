/** Data ISO (com ou sem hora) no formato dd/mm/aaaa. */
export const dataBR = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');
