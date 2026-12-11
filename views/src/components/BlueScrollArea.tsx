import type { ReactNode } from 'react';
import '../styles/components-styles/BlueScrollArea.css';

type BlueScrollAreaProps = {
  children: ReactNode;
  className?: string;
};

export default function BlueScrollArea({ children, className = '' }: BlueScrollAreaProps) {
  return <div className={`sigma-blue-scroll ${className}`.trim()}>{children}</div>;
}
