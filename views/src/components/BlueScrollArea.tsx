import { useEffect, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import '../styles/components-reusable/BlueScrollArea.css';

type BlueScrollAreaProps = {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
};

export function useTableMaxRowsStyle(
  tableRef: RefObject<HTMLTableElement | null>,
  rowCount: number,
  cssVarName: `--${string}`,
  maxRows = 5,
  loading = false,
): CSSProperties | undefined {
  const [maxHeight, setMaxHeight] = useState<number | null>(null);

  useEffect(() => {
    if (loading || rowCount <= maxRows) {
      setMaxHeight(null);
      return;
    }

    const table = tableRef.current;
    if (!table) return;

    const measure = () => {
      const theadHeight = table.querySelector('thead')?.getBoundingClientRect().height ?? 0;
      const bodyRows = Array.from(table.querySelectorAll('tbody tr')).slice(0, maxRows);
      if (bodyRows.length === 0) {
        setMaxHeight(null);
        return;
      }
      const rowsHeight = bodyRows.reduce((sum, row) => sum + row.getBoundingClientRect().height, 0);
      const wrap = table.parentElement;
      const hScrollGap = wrap ? Math.max(0, wrap.offsetHeight - wrap.clientHeight) : 0;
      const nextHeight = Math.ceil(theadHeight + rowsHeight + hScrollGap);
      if (nextHeight <= 0) {
        setMaxHeight(null);
        return;
      }
      setMaxHeight((current) => (current === nextHeight ? current : nextHeight));
    };

    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(table);
    if (table.parentElement) observer.observe(table.parentElement);
    return () => observer.disconnect();
  }, [loading, maxRows, rowCount, tableRef]);

  if (!loading && rowCount <= maxRows) {
    return { [cssVarName]: 'none' } as CSSProperties;
  }
  if (maxHeight !== null) {
    return { [cssVarName]: `${maxHeight}px` } as CSSProperties;
  }
  return undefined;
}

export default function BlueScrollArea({ children, className = '', style }: BlueScrollAreaProps) {
  return (
    <div className={`sigma-blue-scroll ${className}`.trim()} style={style}>
      {children}
    </div>
  );
}
