import { Fragment } from 'react';
import { splitDefinitionItems } from '../utils/termText';

interface DefinitionTextProps {
  text: string;
}

export function DefinitionText({ text }: DefinitionTextProps) {
  const items = splitDefinitionItems(text);
  if (items.length <= 1) return <>{text}</>;

  return (
    <>
      {items.map((item, idx) => (
        <Fragment key={idx}>
          {idx > 0 ? '\n' : null}
          <span className="definition-sense">{item}</span>
        </Fragment>
      ))}
    </>
  );
}
