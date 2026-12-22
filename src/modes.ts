export const modes = {
  standard: ['Volný trénink', 'Po každém pokusu se náhodně vybere další cíl.', '#BDEBD9'],
  sequence: ['Po řadě', 'Od nejnižšího čísla k nejvyššímu a znovu.', '#DAD4FF'],
  shuffle: ['Mix', 'Každé světlo jednou za kolo, pokaždé v náhodném pořadí.', '#FFDBBB'],
  difference: ['Najdi rozdíl', 'Zasáhni jedinou odlišnou barvu. Potřebuješ alespoň 3 světla.', '#FFDAE4'],
  battle: ['Souboj barev', 'Každý má svou barvu. První zásah získá bod a barvy se přemístí. Každý hráč potřebuje jedno světlo.', '#CBE6FF'],
  ten: ['Desítka', 'Máš deset pokusů. Zasáhni co nejvíc cílů do dvou sekund.', '#FFEBAC'],
  rush: ['Zrychlení', 'Začínáš na 3 sekundách. Každý zásah ubere 0,2 s až na 0,6 s. Třetí chyba hru ukončí.', '#C7EDF3'],
} as const;

export type Mode = keyof typeof modes;

// Keep the current target until the attempt completes, even across a pause.
export class Targets {
  private remaining: string[] = [];
  private previous?: string;

  constructor(private readonly ids: string[], private readonly mode: Mode) {}

  current() {
    if (!this.remaining.length) {
      this.remaining = [...this.ids];
      if (this.mode !== 'sequence') {
        for (let i = this.remaining.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [this.remaining[i], this.remaining[j]] = [this.remaining[j], this.remaining[i]];
        }
        if (this.remaining.length > 1 && this.remaining[0] === this.previous) {
          const j = 1 + Math.floor(Math.random() * (this.remaining.length - 1));
          [this.remaining[0], this.remaining[j]] = [this.remaining[j], this.remaining[0]];
        }
      }
    }
    return this.remaining[0];
  }

  advance() {
    this.previous = this.remaining.shift();
    if (this.mode !== 'shuffle' && this.mode !== 'sequence') this.remaining = [];
  }
}



