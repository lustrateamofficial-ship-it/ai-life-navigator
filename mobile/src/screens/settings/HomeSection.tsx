import { useState } from "react";
import { SCREENS, type ScreenId } from "../../../phone/homeLayout";
import { TileEditor } from "../../components/TileEditor";
import { useTiles } from "../../components/TileEditPage";

// Плитки экранов: что показывать и в каком порядке. Свой набор для каждого экрана, без привязки ко времени суток.
export function HomeSection() {
  const [screen, setScreen] = useState<ScreenId>("today");
  return (
    <div className="home-section">
      <div className="seg-tabs" role="tablist" aria-label="Экран">
        {SCREENS.map((s) => (
          <button key={s.id} role="tab" aria-selected={screen === s.id} className={screen === s.id ? "active" : ""} onClick={() => setScreen(s.id)}>
            {s.label}
          </button>
        ))}
      </div>
      <p className="custom-hint">Включай нужное и меняй порядок: тяни за точки слева. Маленькие плитки («½») встают по две в ряд, а одинокая сама растягивается на всю ширину, пустого места не остаётся.</p>
      {/* key: при смене экрана редактор создаётся заново и читает набор плиток именно этого экрана (раньше на «Дневнике» оставался набор «Сегодня» и страница падала) */}
      <ScreenTiles key={screen} screen={screen} />
    </div>
  );
}

function ScreenTiles({ screen }: { screen: ScreenId }) {
  const [ids, setIds] = useTiles(screen);
  return <TileEditor screen={screen} ids={ids} onChange={setIds} />;
}
