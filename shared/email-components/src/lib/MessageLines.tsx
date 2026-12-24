import { Fragment } from "react";

/**
 * A plain text message with real line breaks, because Outlook ignores the
 * `white-space` style and would run the lines together.
 */
export const MessageLines: React.FC<Readonly<{ text?: string }>> = ({
  text = "",
}) => (
  <>
    {text.split(/\r?\n/).map((line, index) => (
      <Fragment key={index}>
        {index > 0 && <br />}
        {line}
      </Fragment>
    ))}
  </>
);
