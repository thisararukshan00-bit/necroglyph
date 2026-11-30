import { strings } from '../../i18n/en';

// Req 7.6: the header must stay compact (no tall hero image) so it is
// visible without scrolling at viewport heights >= 600 px.
export function HauntedHeader() {
  return (
    <header className="haunted-header">
      <h1>{strings.app.title}</h1>
      <p>{strings.app.subtitle}</p>
    </header>
  );
}

export default HauntedHeader;
