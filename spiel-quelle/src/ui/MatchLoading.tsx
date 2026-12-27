/** Ladebild, solange Stadion und Grafikprogramme vorbereitet werden. done: 0 bis 1 */
export function MatchLoading({ title, done }: { title: string; done: number }) {
  return (
    <div className="loading">
      <div>
        <p className="display">{title}</p>
        <div className="loadbar" role="progressbar" aria-label={title} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(done * 100)}>
          <i style={{ transform: `scaleX(${done})` }} />
        </div>
      </div>
    </div>
  );
}
