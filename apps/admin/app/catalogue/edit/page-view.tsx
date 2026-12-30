import { requestLogger, serverClient } from "../../../lib/auth/server";
import { loadTurn } from "../../../lib/car-pictures/turn";
import { currentAdmin } from "../configurator";
import { carsCopy } from "../copy";
import type { CatalogueCar } from "../groups";
import type { Catalogue } from "../load";
import { carsHref, type CarsQuery } from "../query";
import type { CarAnswer } from "../read";
import { readSettings } from "../settings";
import { shownSides } from "../sides";
import { sideKey } from "../../../lib/live/sides";
import { TurnProtection } from "../turn-pictures";
import { CurrentAdminLink, Quiet, Trail } from "../view-parts";
import { editCopy as copy } from "./copy";
import type { Editing } from "./form";
import { InteractionsForm, Pending, SetupForm, Versions } from "./forms";
import { readLiveSettings } from "./live";
import { readHistory } from "./versions";

// One car's Setup or Interactions, to change. It opens what the live file says, never the database's copy.
// A car that is still changed in today's admin is only pointed there.

const Said = ({ children }: { children: string }) => (
  <p className="admin-card border-admin-line text-dense rounded-lg border px-4 py-4">{children}</p>
);

export async function EditCar({
  record,
  car,
  catalogue,
  query,
}: {
  record: CarAnswer;
  car: CatalogueCar;
  catalogue: Catalogue;
  query: CarsQuery;
}) {
  const tab = query.tab === "interactions" ? "interactions" : "setup";
  const [side] = shownSides({ record, car, catalogue, side: query.side });
  const back = carsHref({ car: car.id, tab, side: side?.market ?? null });
  const top = (
    <>
      <Trail
        to={[
          { label: carsCopy.trail, href: "/catalogue" },
          { label: car.brandName, href: carsHref({ brand: car.brand }) },
          { label: car.name, href: back },
        ]}
        here={copy.title[tab]}
      />
      <h2 className="text-lg font-semibold break-words">
        {car.name}
        {side?.marketName ? `: ${carsCopy.setup.of(side.marketName)}` : ""}
      </h2>
    </>
  );
  if (!side?.brandKey || !side.modelKey)
    return (
      <>
        {top}
        <Said>{copy.missing}</Said>
      </>
    );
  const keys = { brandKey: side.brandKey, modelKey: side.modelKey };
  const answer = await readLiveSettings(keys.brandKey, keys.modelKey);
  if (answer.kind !== "ok" || !answer.live.onNewAdmin) {
    const todays =
      answer.kind === "off" || (answer.kind === "ok" && answer.live.onNewAdmin === false);
    return (
      <>
        {top}
        <Said>
          {todays ? copy.todays : answer.kind === "no_car" ? copy.missing : copy.cantRead}
        </Said>
        {todays && catalogue.origin ? (
          <div>
            <CurrentAdminLink primary href={currentAdmin.cars(catalogue.origin, keys.brandKey)}>
              {carsCopy.setup.edit}
            </CurrentAdminLink>
          </div>
        ) : null}
      </>
    );
  }

  const { live } = answer;
  const history = await readHistory(await serverClient(), keys, live, await requestLogger());
  const editing: Editing = {
    ...keys,
    fingerprint: live.fingerprint,
    sections: live.sections,
    choices: live.choices,
    seen: history?.versions[0]?.version ?? 0,
  };
  const { interactions, interactionBase } = readSettings({ ...live.sections });
  return (
    <>
      {top}
      <div className="text-dense">
        <Quiet>
          {copy.live} {copy.note}
          {side.others.length > 0 ? ` ${carsCopy.setup.sameAs(side.others.join(", "))}` : ""}
        </Quiet>
      </div>
      {history?.pending ? <Pending of={editing} version={history.pending} /> : null}
      {history === null ? (
        // Without them a save couldn't say what it replaces, so none is offered.
        <Said>{copy.versions.failed}</Said>
      ) : tab === "setup" ? (
        <SetupForm of={editing} />
      ) : (
        <>
          <div className="text-dense">
            <TurnProtection
              later={catalogue.pictures}
              side={sideKey(keys.brandKey, keys.modelKey)}
            />
          </div>
          <InteractionsForm
            of={editing}
            later={loadTurn(
              {
                ...keys,
                colour: interactionBase.exteriorColorId ?? null,
                trim: interactionBase.gradeId ?? null,
              },
              interactions.flatMap((i) => i.positions.flatMap((p) => p.frame ?? [])),
            )}
          />
        </>
      )}
      {history ? <Versions of={editing} history={history} /> : null}
    </>
  );
}
