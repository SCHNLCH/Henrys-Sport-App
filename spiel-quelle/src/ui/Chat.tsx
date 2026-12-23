import { useEffect, useRef, useState, type ReactNode } from 'react';

export interface ChatMsg {
  id: number;
  from: 'me' | 'ai' | 'system' | 'error';
  text: string;
}

let nextId = 1;
export const msg = (from: ChatMsg['from'], text: string): ChatMsg => ({ id: nextId++, from, text });
/** Gespeicherte Nachrichten bekommen neue ids, damit nichts doppelt vorkommt */
export const restoreMsgs = (m: ChatMsg[]): ChatMsg[] => m.map((x) => msg(x.from, x.text));

interface Props {
  messages: ChatMsg[];
  onSend: (text: string) => void;
  placeholder: string;
  disabled?: boolean;
  quick?: ReactNode;
  suggestions?: string[];
  listId?: string;
}

export function Chat({ messages, onSend, placeholder, disabled, quick, suggestions, listId }: Props) {
  const [text, setText] = useState('');
  const logRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [messages]);
  return (
    <div className="chat">
      <div className="chatlog" ref={logRef} aria-live="polite">
        {messages.map((m) => (
          <div key={m.id} className={`bubble ${m.from}`}>
            {m.text}
          </div>
        ))}
      </div>
      {quick && <div className="quick">{quick}</div>}
      <form
        className="chatinput"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          onSend(text);
          setText('');
        }}
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={placeholder}
          disabled={disabled}
          list={suggestions ? listId : undefined}
          enterKeyHint="send"
          aria-label="Chat-Eingabe"
        />
        {suggestions && (
          <datalist id={listId}>
            {suggestions.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        )}
        <button type="submit" className="send" disabled={disabled || !text.trim()} aria-label="Senden">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12l16-8-6 16-2-7z" fill="currentColor" /></svg>
        </button>
      </form>
    </div>
  );
}
