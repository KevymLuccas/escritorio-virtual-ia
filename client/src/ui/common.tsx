import type { ReactNode } from 'react';
import type { Appearance } from '../../../shared/types.ts';
import { Icon, type IconName } from './icons.tsx';

export function Panel({ title, icon, onClose, children, wide, side = 'center', footer }: {
  title: string; icon?: IconName; onClose: () => void; children: ReactNode; wide?: boolean; side?: 'center' | 'right' | 'left'; footer?: ReactNode;
}) {
  return (
    <div className={`panel panel-${side} ${wide ? 'wide' : ''}`} role="dialog" aria-label={title}>
      <header className="panel-head">
        <h2>{icon && <Icon name={icon} size={16} className="ico" />}{title}</h2>
        <button className="x" onClick={onClose} aria-label="Fechar"><Icon name="x" size={14} /></button>
      </header>
      <div className="panel-body">{children}</div>
      {footer && <footer className="panel-foot">{footer}</footer>}
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: [T, string][] }) {
  return (
    <div className="tabs">
      {items.map(([k, label]) => (
        <button key={k} className={k === value ? 'on' : ''} onClick={() => onChange(k)}>{label}</button>
      ))}
    </div>
  );
}

export function Meter({ value, color }: { value: number; color?: string }) {
  return <div className="meter"><i style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: color }} /></div>;
}

export const fmtMoney = (n: number) => `$ ${Math.round(n).toLocaleString('pt-BR')}`;
export const fmtTime = (ts: number) => new Date(ts).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/** Lê um arquivo de imagem e devolve um dataURL reduzido (fotos e logos leves). */
export function imageToDataUrl(file: File, max = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) return reject(new Error('Selecione um arquivo de imagem.'));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const cv = document.createElement('canvas');
      cv.width = Math.round(img.width * k);
      cv.height = Math.round(img.height * k);
      cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(url);
      resolve(cv.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Não foi possível ler a imagem.')); };
    img.src = url;
  });
}

const hex = (r: number, g: number, b: number) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

/**
 * Aproxima o personagem da fotografia amostrando cores de três regiões
 * (cabelo no topo, pele no centro, roupa na base). É uma estimativa por cor,
 * não reconhecimento facial.
 */
export function appearanceFromPhoto(dataUrl: string): Promise<Partial<Appearance>> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const S = 64;
      const cv = document.createElement('canvas');
      cv.width = cv.height = S;
      const g = cv.getContext('2d', { willReadFrequently: true })!;
      g.drawImage(img, 0, 0, S, S);
      const avg = (x0: number, y0: number, x1: number, y1: number) => {
        const d = g.getImageData(Math.floor(x0 * S), Math.floor(y0 * S), Math.ceil((x1 - x0) * S), Math.ceil((y1 - y0) * S)).data;
        let r = 0, gg = 0, b = 0, n = 0;
        for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++; }
        return [r / n, gg / n, b / n] as const;
      };
      const skin = avg(0.4, 0.38, 0.6, 0.58);
      const hair = avg(0.35, 0.06, 0.65, 0.18);
      const top = avg(0.3, 0.86, 0.7, 0.98);
      const lum = (c: readonly number[]) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
      const out: Partial<Appearance> = { skin: hex(...skin), hairColor: hex(...hair), top: hex(...top) };
      // topo muito parecido com a pele sugere pouco cabelo
      if (Math.abs(lum(hair) - lum(skin)) < 18) out.hair = 'bald';
      resolve(out);
    };
    img.onerror = () => resolve({});
    img.src = dataUrl;
  });
}
