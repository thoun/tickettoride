import { DestinationSelection } from "./destination-deck";
import { EndScore } from "./end-score";
import { LegendaryCharacterManager } from "./LegendaryCharactersManager";
import { TtrMap } from "./map";
import { PlayerTable } from "./player-table/player-table";
import { ChooseActionState, EnteringChooseActionArgs } from "./states/ChooseAction";
import { ChooseLegendaryCharacterState } from "./states/ChooseLegendaryCharacter";
import { ChooseStartingCityState } from "./states/ChooseStartingCity";
import { ConfirmTunnelState } from "./states/ConfirmTunnel";
import { ChooseStockShareState } from "./states/ChooseStockShare";
import { DrawSecondCardState } from "./states/DrawSecondCard";
import { PlaceTrackPieceState } from "./states/PlaceTrackPiece";
import { PlaceCityMarkerState } from "./states/PlaceCityMarker";
import { MoveAlvinState } from "./states/MoveAlvin";
import { TrainCarSelection } from "./train-car-deck/train-car-deck";
import { WagonsAnimation } from "./wagons-animation";
import { BgaAutofit } from "./libs";

const ANIMATION_MS = 500;

type BonusCardType = 'longest-path' | 'globetrotter' | 'most-connected-cities';

export class Game {
    public bga: Bga;
    public gamedatas: TicketToRideGamedatas;

    public chooseActionState: ChooseActionState;
    public placeTrackPieceState: PlaceTrackPieceState;
    public ChooseLegendaryCharacterState: ChooseLegendaryCharacterState;

    public map: TtrMap;
    public trainCarSelection: TrainCarSelection;
    public playerTable: PlayerTable | null = null;
    private destinationSelection: DestinationSelection;
    private endScore: EndScore;

    private trainCarCounters: Counter[] = [];
    public stationCounters: Counter[] = [];
    public cityMarkerCounters: Counter[] = [];
    private trainCarCardCounters: Counter[] = [];
    private ferryCardCounters: Counter[] = [];
    public destinationCardCounters: Counter[] = [];
    private completedDestinationsCounter: Counter;
    public legendaryCharacterManager: LegendaryCharacterManager;

    private animations: WagonsAnimation[] = [];
    private temporaryHighlightedDestinationTimeout: number | null = null;

    private TOOLTIP_DELAY = document.body.classList.contains('touch-device') ? 1500 : undefined;

    constructor(bga: Bga) {
        this.bga = bga;

        this.ChooseLegendaryCharacterState = new ChooseLegendaryCharacterState(this, bga);
        this.chooseActionState = new ChooseActionState(this, bga);
        this.placeTrackPieceState = new PlaceTrackPieceState(this, bga);
        this.bga.states.register('PlaceTrackPiece', this.placeTrackPieceState);
        this.bga.states.register('PlaceCityMarker', new PlaceCityMarkerState(this, bga));
        this.bga.states.register('MoveAlvin', new MoveAlvinState(this, bga));
        this.bga.states.register('ChooseLegendaryCharacter', this.ChooseLegendaryCharacterState);
        this.bga.states.register('ChooseStartingCity', new ChooseStartingCityState(this, bga));
        this.bga.states.register('chooseAction', this.chooseActionState);
        this.bga.states.register('drawSecondCard', new DrawSecondCardState(this, bga));
        this.bga.states.register('confirmTunnel', new ConfirmTunnelState(this, bga));
        this.bga.states.register('ChooseStockShare', new ChooseStockShareState(this, bga));
        this.bga.states.register('ChooseStockShareDummy', new ChooseStockShareState(this, bga));

        this.bga.userPreferences.onChange = (id, val) => this.onUserPreferenceChanged(id, val);

        this.legendaryCharacterManager = new LegendaryCharacterManager();
    }
    
    /*
        setup:

        This method must set up the game user interface according to current game situation specified
        in parameters.

        The method is called each time the game interface is displayed to a player, ie:
        _ when the game starts
        _ when a player refreshes the game page (F5)

        "gamedatas" argument contains all datas retrieved by your "getAllDatas" PHP method.
    */

    public setup(gamedatas: TicketToRideGamedatas) {
        this.gamedatas = gamedatas;

        this.bga.gameArea.getElement().insertAdjacentHTML('beforeend', `
            <div id="score">
                <div id="table-wrapper">
                    <table>
                        <tbody id="score-table-body">
                        </tbody>
                    </table>
                </div>
            </div>

            <div id="map-zoom-wrapper">
                <div id="resized">
                    <div id="main-line">
                        <div id="map-and-borders">
                            <div id="map-zoom" class="disable-scrollbars">
                                <div id="map"></div>
                            </div>
                            <div id="zoom-button"></div>
                            <div id="map-destination-highlight-shadow"></div>
                        </div>

                        <div id="train-car-deck">
                            <div id="train-car-deck-hidden-pile" class="hidden-pile stock">
                                <div id="train-car-deck-level" class="deck-level"></div>
                                <div id="auto-pick-controls"></div>
                                <div id="train-car-deck-draw-buttons" class="train-car-deck-hidden-pile-tooltip">
                                    ${[1, 2].map(number => `<div role="button" id="train-car-deck-hidden-pile${number}" class="button ${number === 1 ? 'left' : 'right'}-radius" data-number="${number}">${number}</div>`).join('')}
                                </div>
                            </div>
                            <div id="visible-train-cards">
                                ${[1, 2, 3, 4, 5].map(number => `<div id="visible-train-cards-stock${number}" class="stock"></div>`).join('')}
                            </div>

                            <div id="destination-deck-hidden-pile" class="hidden-pile stock destination-deck-hidden-pile-tooltip">
                                <div id="destination-deck-level" class="deck-level"></div>
                            </div>
                            <div id="destination-deck" class="hidden">
                                <div id="destination-stock"></div>
                                <div id="visible-train-cards-mini">
                                    ${[1, 2, 3, 4, 5].map(number => `<div id="visible-train-cards-mini${number}" class="train-car-color icon"></div>`).join('')}
                                </div>
                            </div>                
                        </div>
                    </div>
                </div>
            </div>
            ${this.getBonusCardsHtml()}
        `);
        
        const map = this.getMap();
        document.body.style.setProperty('--map-width', `${map.width}px`);
        document.body.style.setProperty('--map-height', `${map.height}px`);
        if (map.width < map.height) {
            document.body.classList.add('vertical-map');
        }
        Object.entries(map.cities).forEach(entry => entry[1].id = Number(entry[0]));
        Object.entries(map.routes).forEach(entry => entry[1].id = Number(entry[0]));
        Object.entries(map.destinations).forEach(typeEntry => Object.entries(typeEntry[1]).forEach(entry => entry[1].id = Number(entry[0])));

        document.getElementById(`score`).insertAdjacentHTML(`beforebegin`, `<link rel="stylesheet" type="text/css" href="${g_gamethemeurl}modules/css/${map.code}/map.css"/>`);

        this.bga.images.preloadImages([
            `${map.code}/map.webp`,
            ...map.preloadImages.map(filename => `${map.code}/${filename}`)
        ]);
        if (gamedatas.legendaryCharactersExpansionActive) {
            this.bga.images.preloadImages(['legendary-characters/legendary-characters.webp']);
        }

        console.log("Starting game setup");
        
        this.gamedatas = gamedatas;

        console.log('gamedatas', gamedatas);

        this.map = new TtrMap(this, map, Object.values(gamedatas.players), gamedatas.claimedRoutes, gamedatas.builtStations, gamedatas.map.illustration, gamedatas.mapSpecificData);
        this.map.setPlacedCityMarkers(gamedatas.placedCityMarkers ?? []);
        this.trainCarSelection = new TrainCarSelection(this, 
            gamedatas.visibleTrainCards,
            gamedatas.trainCarDeckCount,
            gamedatas.destinationDeckCount,
            gamedatas.trainCarDeckMaxCount,
            gamedatas.destinationDeckMaxCount,
        );
        this.destinationSelection = new DestinationSelection(this, map);

        const player = gamedatas.players[this.getPlayerId()];
        if (player) {
            this.playerTable = new PlayerTable(this, player, gamedatas.handTrainCars, gamedatas.handDestinations, gamedatas.completedDestinations);
        }

        this.createPlayerPanels(gamedatas);

        if (gamedatas.lastTurn) {
            this.notif_lastTurn(false);
        }
        if (Number(gamedatas.gamestate.id) >= 90) { // score or end
            this.onEnteringEndScore(true);
        }

        this.setupNotifications();

        if (player && Number(gamedatas.gamestate.id) < 90) {
            const controls = document.getElementById('auto-pick-controls');
            ['pointerup', 'touchend', 'click'].forEach(type => controls.addEventListener(type, event => event.stopPropagation()));
            this.bga.statusBar.addActionButton(
                '<i class="fa6 fa6-bolt" aria-hidden="true"></i>',
                () => this.showAutoPickPopin(),
                {
                    id: 'auto-pick-train-car-cards',
                    color: 'secondary',
                    destination: controls,
                    tooltip: _('Auto-pick train car cards'),
                },
            );
            this.updateAutoPickButton();
        }

        this.bga.gameui.onScreenWidthChange = () => this.map.setAutoZoom();

        if (this.gamedatas.map.multilingualPdfRulesUrl || this.gamedatas.map.rulesDifferences) {
            this.bga.statusBar.addActionButton(
                _('Rules differences between USA and current map'), 
                () => this.createRulesPopin(), 
                { id: 'rules-differences-btn', destination: document.getElementById(`player_boards`) }
            );
        }

        BgaAutofit.init();

        console.log("Ending game setup");
    }

    ///////////////////////////////////////////////////
    //// Game & client states

    private updateAutoPickButton() {
        const target = this.gamedatas.players[this.getPlayerId()]?.autoPickTrainCarCards ?? 0;
        const button = document.getElementById('auto-pick-train-car-cards');
        if (button) {
            button.classList.toggle('enabled', target > 0);
            button.dataset.target = target > 0 ? String(target) : '';
        }
        const disableButton = document.getElementById('auto-pick-disable') as HTMLButtonElement;
        if (disableButton) {
            disableButton.disabled = target === 0;
        }
    }

    private showAutoPickPopin() {
        const storageKey = 'TicketToRide-auto-pick';
        let saved: Partial<{ value: number } & TicketToRideGamedatas['autoPickSettings']> = {};
        try {
            saved = JSON.parse(localStorage.getItem(storageKey) ?? '{}') ?? {};
        } catch {
            // Use the table settings if browser storage is unavailable or unreadable.
        }

        const activeTarget = this.gamedatas.players[this.getPlayerId()].autoPickTrainCarCards ?? 0;
        const target = Number.isInteger(saved.value) && saved.value >= 2 && saved.value <= 50 ? saved.value : activeTarget;
        const settings = this.gamedatas.autoPickSettings;
        const stopOnVisibleCard = typeof saved.stopOnVisibleCard === 'boolean' ? saved.stopOnVisibleCard : settings?.stopOnVisibleCard;
        const stopOnNewDestinations = typeof saved.stopOnNewDestinations === 'boolean' ? saved.stopOnNewDestinations : settings?.stopOnNewDestinations;
        const minimum = Math.max(2, this.trainCarCardCounters[this.getPlayerId()].getValue() + 1);
        this.bga.dialogs.generic(_('Auto-pick train car cards'), `
            <form id="auto-pick-form">
                <label for="auto-pick-target">${_('Auto-pick cards from the deck until I have at least this many cards or someone changes the map:')}</label>
                <input id="auto-pick-target" type="number" min="${minimum}" max="50" step="1" required value="${target || ''}">
                <div class="auto-pick-settings">
                    <label><input id="auto-pick-stop-on-visible-card" type="checkbox" ${stopOnVisibleCard ? 'checked' : ''}> ${_('Stop if a player picks a visible card')}</label>
                    <label><input id="auto-pick-stop-on-new-destinations" type="checkbox" ${stopOnNewDestinations ? 'checked' : ''}> ${_('Stop if a player picks new destinations')}</label>
                </div>
                <div class="auto-pick-actions">
                    <button type="submit" class="bgabutton bgabutton_blue">${_('Confirm')}</button>
                    <button type="button" id="auto-pick-disable" class="bgabutton bgabutton_gray" ${activeTarget === 0 ? 'disabled' : ''}>${_('Disable')}</button>
                    <button type="button" id="auto-pick-cancel" class="bgabutton bgabutton_gray">${_('Cancel')}</button>
                </div>
            </form>
        `, {
            id: 'autoPickTrainCarCards',
            beforeShow: dialog => {
                const form = document.getElementById('auto-pick-form') as HTMLFormElement;
                const save = (value: number) => {
                    const settings = {
                        stopOnVisibleCard: (document.getElementById('auto-pick-stop-on-visible-card') as HTMLInputElement).checked,
                        stopOnNewDestinations: (document.getElementById('auto-pick-stop-on-new-destinations') as HTMLInputElement).checked,
                    };
                    this.bga.actions.performAction('actSetAutoPickTrainCarCards', { value, ...settings }, { checkAction: false })?.then(() => {
                        this.gamedatas.autoPickSettings = settings;
                        try {
                            localStorage.setItem(storageKey, JSON.stringify({ value: value || target || undefined, ...settings }));
                        } catch {
                            // The table settings were saved even if browser storage is unavailable.
                        }
                        dialog.destroy();
                    });
                };
                form.addEventListener('submit', event => {
                    event.preventDefault();
                    if (form.reportValidity()) {
                        save((document.getElementById('auto-pick-target') as HTMLInputElement).valueAsNumber);
                    }
                });
                document.getElementById('auto-pick-disable').addEventListener('click', () => save(0));
                document.getElementById('auto-pick-cancel').addEventListener('click', () => dialog.destroy());
            },
        });
    }

    notif_setPlayerCounter(notif: Notif<{ name: string; playerId: number; value?: number }>) {
        if (notif.args.name === 'autoPickTrainCarCards' && notif.args.playerId == this.getPlayerId() && notif.args.value !== undefined) {
            this.gamedatas.players[this.getPlayerId()].autoPickTrainCarCards = notif.args.value;
            this.updateAutoPickButton();
        }
    }

    notif_setPlayerCounterAll(notif: Notif<{ name: string; value: number }>) {
        const player = this.gamedatas.players[this.getPlayerId()];
        if (notif.args.name === 'autoPickTrainCarCards' && player) {
            player.autoPickTrainCarCards = notif.args.value;
            this.updateAutoPickButton();
        }
    }

    // onEnteringState: this method is called each time we are entering into a new game state.
    //                  You can use this method to perform some user interface changes at this moment.
    //
    public onEnteringState(stateName: string, args: any) {
        console.log('Entering state: '+stateName, args.args);

        switch (stateName) {
            case 'privateChooseInitialDestinations': case 'chooseInitialDestinations': case 'chooseAdditionalDestinations':
                if (args?.args) {
                    const chooseDestinationsArgs = args.args as EnteringChooseDestinationsArgs;
                    const destinationReferences = chooseDestinationsArgs.destinations || chooseDestinationsArgs._private?.destinations;
                    if (destinationReferences && this.bga.players.isCurrentPlayerActive()) {
                        const destinations = destinationReferences.map(destination =>
                            this.getDestinationFromReference(destination, 'pick', this.getPlayerId())
                        );
                        destinations.forEach(destination => this.map.setSelectableDestination(destination, true));
                        this.destinationSelection.setCards(destinations, chooseDestinationsArgs.minimum, this.trainCarSelection.getVisibleColors());
                        this.destinationSelection.selectionChange();
                    }
                }
                break;
            case 'endScore':
                this.onEnteringEndScore();
                break;
        }
    }

    /**
     * Show score board.
     */ 
    private onEnteringEndScore(fromReload: boolean = false) {
        this.bga.gameArea.removeLastTurnBanner();

        this.map.revealStockShares();

        document.getElementById('score').style.display = 'flex';

        this.endScore = new EndScore(this, Object.values(this.gamedatas.players), fromReload, this.gamedatas.bestScore);
    }

    // onLeavingState: this method is called each time we are leaving a game state.
    //                 You can use this method to perform some user interface changes at this moment.
    //
    public onLeavingState(stateName: string) {
        console.log('Leaving state: '+stateName);

        switch (stateName) {
            case 'privateChooseInitialDestinations': case 'chooseInitialDestinations': case 'chooseAdditionalDestinations':
                this.destinationSelection.hide();
                this.map.clearDestinationChoiceMarkers();
                break;
            case 'multiChooseInitialDestinations':
                this.destinationSelection.hide();
                (Array.from(document.getElementsByClassName('player-turn-order')) as HTMLDivElement[]).forEach(elem => elem.remove());
                break;
        }
    }

    // onUpdateActionButtons: in this method you can manage "action buttons" that are displayed in the
    //                        action status bar (ie: the HTML links in the status bar).
    //
    public onUpdateActionButtons(stateName: string, args: any) {
        if(this.bga.players.isCurrentPlayerActive()) {
            switch (stateName) {
                case 'privateChooseInitialDestinations':
                    this.bga.statusBar.addActionButton(_("Keep selected destinations"), () => this.chooseInitialDestinations(), { id: 'chooseInitialDestinations_button' });
                    this.destinationSelection.selectionChange();
                    break;   
                case 'chooseAdditionalDestinations':
                    this.bga.statusBar.addActionButton(_("Keep selected destinations"), () => this.chooseAdditionalDestinations(), { id: 'chooseAdditionalDestinations_button' });
                    dojo.addClass('chooseAdditionalDestinations_button', 'disabled');
                    break;
            }
        }
    } 
    

    ///////////////////////////////////////////////////
    //// Utility methods


    ///////////////////////////////////////////////////
    
    public isGlobetrotterBonusActive(): boolean {
        return this.gamedatas.isGlobetrotterBonusActive;
    }

    public isLongestPathBonusActive(): boolean {
        return this.gamedatas.isLongestPathBonusActive;
    }

    public getBonusCardDescription(type: BonusCardType): string {
        switch (type) {
            case 'longest-path':
                return _('The player who has the Longest Continuous Path of routes receives this special bonus card and adds 10 points to his score.');
            case 'globetrotter':
                return _('The player who completed the most Destination tickets receives this special bonus card and adds ${points} points to his score.').replace('${points}', String(this.getMap().pointsForGlobetrotter ?? 15));
            case 'most-connected-cities':
                return _('The player who connected the most cities in one continuous network receives this special bonus card and adds ${points} points to his score.').replace('${points}', String(this.getMap().pointsForMostConnectedCities ?? 10));
        }
    }

    public setTooltip(id: string, html: string) {
        this.bga.gameui.addTooltipHtml(id, html, this.TOOLTIP_DELAY);
    }
    public setTooltipToClass(className: string, html: string) {
        this.bga.gameui.addTooltipHtmlToClass(className, html, this.TOOLTIP_DELAY);
    }
      
    /**
     * Handle user preferences changes.
     */
    onUserPreferenceChanged(prefId: number, prefValue: number) {
        switch (prefId) {
            case 201: // 1 = buttons, 2 = double click to pick 2 cards
                document.getElementById('train-car-deck-hidden-pile').classList.toggle('buttonselection', prefValue == 1);
                break;
            case 203:
                this.map.setOutline();
                break;
            case 204:
                document.getElementsByTagName('html')[0].dataset.colorBlind = (prefValue == 1).toString();
                this.playerTable?.updateColorBlindRotation();
                break;
            case 205:
                document.getElementById('train-car-deck').prepend(document.getElementById(prefValue == 1 ? 'train-car-deck-hidden-pile' : 'destination-deck-hidden-pile'));
                document.getElementById('train-car-deck').append(document.getElementById(prefValue == 1 ? 'destination-deck-hidden-pile': 'train-car-deck-hidden-pile'));
                document.getElementById('destination-deck-hidden-pile').classList.toggle('top', prefValue == 2);
                break;
            case 210:
                this.map.setAutoZoom();
                break;
        }
    }

    public isColorBlindMode(): boolean {
        return this.bga.userPreferences.get(204) === 1;
    }

    public getPlayerId(): number {
        return this.bga.players.getCurrentPlayerId();
    }

    public getPlayerScore(playerId: number): number {
        return this.bga.playerPanels.getScoreCounter(playerId)?.getValue() ?? Number(this.gamedatas.players[playerId].score);
    }

    public getMaximumDoubleRoutes(): number {
        return this.gamedatas.map.maximumPlayerForDoubleRoutes[Object.values(this.gamedatas.players).length] ?? 2;
    }
    public getMaximumTripleRoutes(): number {
        return this.gamedatas.map.maximumPlayerForTripleRoutes[Object.values(this.gamedatas.players).length] ?? 3;
    }

    public getOtherDoubleRoutes(route: Route): Route[] {
        return Object.values(this.gamedatas.map.routes).filter(otherRoute =>
            route.id !== otherRoute.id
            && route.from === otherRoute.from
            && route.to === otherRoute.to
            && (this.gamedatas.map.differentLengthRoutesAreDoubleRoutes || route.spaces.length === otherRoute.spaces.length)
        );
    }

    public getMap(): TicketToRideMap {
        return this.gamedatas.map;
    }

    public getCityName(id: number): string {
        return this.gamedatas.map.cities[id].name;
    }

    /**
     * Place counters on player panels.
     */ 
    private createPlayerPanels(gamedatas: TicketToRideGamedatas) {

        Object.values(gamedatas.players).forEach(player => {
            const playerId = Number(player.id);

            document.getElementById(`overall_player_board_${player.id}`).dataset.playerColor = player.color;

            // public counters
            this.bga.playerPanels.getElement(playerId).insertAdjacentHTML('beforeend', `<div class="counters">
                <div id="train-car-counter-${player.id}-wrapper" class="counter train-car-counter">
                    <div class="icon train" data-player-color="${player.color}" data-color-blind-player-no="${player.playerNo}"></div> 
                    <span id="train-car-counter-${player.id}"></span>
                </div>${this.gamedatas.map.stations !== null ? `
                <div id="station-counter-${player.id}-wrapper" class="counter station-counter">
                    <div class="icon station" data-player-color="${player.color}" data-color-blind-player-no="${player.playerNo}"></div> 
                    <span id="station-counter-${player.id}"></span>
                </div>` : ''}
                ${this.gamedatas.map.cityMarkers != null ? `
                <div class="counter city-marker-counter" title="${_('Remaining City Markers')}">
                    <div class="icon city-marker" data-player-color="${player.color}" data-color-blind-player-no="${player.playerNo}"></div>
                    <span id="city-marker-counter-${player.id}"></span>
                </div>` : ''}
                <div id="train-car-card-counter-${player.id}-wrapper" class="counter train-car-card-counter">
                    <div class="icon train-car-card-icon"></div> 
                    <span id="train-car-card-counter-${player.id}"></span>
                </div>${this.gamedatas.map.ferryCards ? `
                <div id="ferry-card-counter-${player.id}-wrapper" class="counter ferry-card-counter">
                    <div class="icon ferry-card-icon"></div>
                    <span id="ferry-card-counter-${player.id}"></span>/ 2
                </div>` : ''}
                <div id="destinations-counter-${player.id}-wrapper" class="counter destinations-counter">
                    <div class="icon destination-card"></div> 
                    <span id="completed-destinations-counter-${player.id}">${this.getPlayerId() !== playerId ? '?' : ''}</span>/<span id="destination-card-counter-${player.id}">?</span>
                </div>
            </div>`);

            const trainCarCounter = new ebg.counter();
            trainCarCounter.create(`train-car-counter-${player.id}`);
            trainCarCounter.setValue(player.remainingTrainCarsCount);
            this.trainCarCounters[playerId] = trainCarCounter;

            if (this.gamedatas.map.stations !== null) {
                const stationCounter = new ebg.counter();
                stationCounter.create(`station-counter-${player.id}`);
                stationCounter.setValue(player.remainingStations);
                this.stationCounters[playerId] = stationCounter;
            }

            if (this.gamedatas.map.cityMarkers != null) {
                const counter = new ebg.counter();
                counter.create(`city-marker-counter-${player.id}`);
                counter.setValue(player.remainingCityMarkers);
                this.cityMarkerCounters[playerId] = counter;
            }
            const trainCarCardCounter = new ebg.counter();
            trainCarCardCounter.create(`train-car-card-counter-${player.id}`);
            trainCarCardCounter.setValue(player.trainCarsCount);
            this.trainCarCardCounters[playerId] = trainCarCardCounter;

            if (this.gamedatas.map.ferryCards) {
                const ferryCardCounter = new ebg.counter();
                ferryCardCounter.create(`ferry-card-counter-${player.id}`);
                ferryCardCounter.setValue(player.mapSpecificData.ferryCards ?? 0);
                this.ferryCardCounters[playerId] = ferryCardCounter;
            }

            const destinationCardCounter = new ebg.counter();
            destinationCardCounter.create(`destination-card-counter-${player.id}`);
            if (player.destinationsCount === null) {
                document.getElementById(`destination-card-counter-${player.id}`).innerHTML = '?';
            } else {
                destinationCardCounter.setValue(player.destinationsCount);
            }
            this.destinationCardCounters[playerId] = destinationCardCounter;

            // private counters
            if (this.getPlayerId() === playerId) {
                this.completedDestinationsCounter = new ebg.counter();
                this.completedDestinationsCounter.create(`completed-destinations-counter-${player.id}`);
                this.completedDestinationsCounter.setValue(gamedatas.completedDestinations.length);
            }

            if (gamedatas.showTurnOrder && Number(gamedatas.gamestate.id) < 30) { // don't show turn order if game is already started (refresh or TB game)
                this.bga.playerPanels.getElement(playerId).insertAdjacentHTML('beforeend', `<div class="player-turn-order">${_('Player ${number}').replace('${number}', `<strong>${player.playerNo}</strong>`)}</div>`);
            }

            if (player.legendaryCharacter) {
                this.setCharacter(playerId, player.legendaryCharacter, player.legendaryCharacterState);
            }
        });

        this.setTooltipToClass('train-car-counter', _("Remaining train cars"));
        this.setTooltipToClass('train-car-card-counter', _("Train cars cards"));
        this.setTooltipToClass('ferry-card-counter', _("Ferry cards"));
        this.setTooltipToClass('destinations-counter', _("Completed / Total destination cards"));
    }

    public createPlayerZones(tableZoneLabel: string | null, includePlayerZones = true) {
        let html = includePlayerZones ? `
            <div class="player-zones">
            ${this.gamedatas.playerorder.map(playerId => this.bga.players.getPlayerById(playerId)).map(player => `
                <div id="player-zone-${player.id}" class="player-zone" style="--background: #${player.color}44;">
                    <div class="player-zone-name-wrapper">${this.bga.players.getFormattedPlayerName(Number(player.id))}</div>
                    <div class="player-zone-content"></div>
                </div>
            `).join('')}
            </div>` : '';

        if (tableZoneLabel) {
            html += `
            <div class="player-zones">
                <div id="player-zone-table" class="player-zone player-zone-table" style="--background: #88888888;">
                    <div class="player-zone-name-wrapper">${tableZoneLabel}</div>
                    <div class="player-zone-content"></div>
                </div>
            </div>
            `;
        }

        document.getElementById('map-zoom-wrapper').insertAdjacentHTML('afterend', html);
    }

    private getBonusCardsHtml(): string {
        const activeCards: BonusCardType[] = [];
        if (this.isLongestPathBonusActive()) {
            activeCards.push('longest-path');
        }
        if (this.isGlobetrotterBonusActive()) {
            activeCards.push('globetrotter');
        }
        if (this.getMap().pointsForMostConnectedCities != null) {
            activeCards.push('most-connected-cities');
        }
        if (!activeCards.length) {
            return '';
        }

        return `
            <div id="end-game-bonus-cards">
                ${activeCards.map(type => `
                    <div class="bonus-card-row">
                        <div class="bonus-card ${type}" aria-hidden="true"></div>
                        <small>${this.getBonusCardDescription(type)}</small>
                    </div>
                `).join('')}
            </div>
        `;
    }

    public getPlayerZoneContentElement(id: number | string): HTMLDivElement {
        return document.getElementById(`player-zone-${id}`).querySelector('.player-zone-content') as HTMLDivElement;
    }
    
    /**
     * Update player score.
     */ 
    private setPoints(playerId: number, points: number) {
        this.bga.playerPanels.getScoreCounter(playerId).toValue(points);
    }
    
    /** 
     * Highlight active destination.
     */ 
    public setActiveDestination(destination: Destination | null, previousDestination: Destination = null): void {
        this.map.setActiveDestination(destination, previousDestination);
    }

    /** 
     * Highlight destination (on destination mouse over).
     */ 
    public setHighligthedDestination(destination: Destination | null): void {
        if (destination === null) {
            this.clearTemporaryHighlightedDestinationTimeout();
        }
        this.map.setHighligthedDestination(destination);
    }

    /** 
     * Highlight destination for a short time (on destination click without hover support).
     */ 
    public setTemporaryHighligthedDestination(destination: Destination, duration: number = 1200): void {
        this.clearTemporaryHighlightedDestinationTimeout();
        this.map.setHighligthedDestination(destination);
        this.temporaryHighlightedDestinationTimeout = window.setTimeout(() => {
            this.temporaryHighlightedDestinationTimeout = null;
            this.map.setHighligthedDestination(null);
        }, duration);
    }

    private clearTemporaryHighlightedDestinationTimeout(): void {
        if (this.temporaryHighlightedDestinationTimeout !== null) {
            window.clearTimeout(this.temporaryHighlightedDestinationTimeout);
            this.temporaryHighlightedDestinationTimeout = null;
        }
    }
    
    /** 
     * Highlight cities of selected destination.
     */ 
    public setSelectedDestination(destination: Destination, visible: boolean): void {
        this.map.setSelectedDestination(destination, visible);
    }

    /** 
     * Highlight cities player must connect for its objectives.
     */ 
    public setDestinationsToConnect(destinations: Destination[]): void {
        this.map.setDestinationsToConnect(destinations);
    }
    
    /** 
     * Place player table to the left or the bottom of the map.
     */ 
    public setPlayerTablePosition(left: boolean) {
        this.playerTable?.setPosition(left);
    }
    
    /** 
     * Get current zoom.
     */ 
    public getZoom(): number {
        return this.map.getZoom();
    }
    
    /** 
     * Get current player.
     */ 
    public getCurrentPlayer(): TicketToRidePlayer {
        return this.gamedatas.players[this.getPlayerId()];
    }

    /** 
     * Add an animation to the animation queue, and start it if there is no current animations.
     */ 
    public addAnimation(animation: WagonsAnimation) {
        this.animations.push(animation);
            if (this.animations.length === 1) {
                this.animations[0].animate();
            };
    }

    /** 
     * Start the next animation in animation queue.
     */ 
    public endAnimation(ended: WagonsAnimation) {
        const index = this.animations.indexOf(ended);
        if (index !== -1) {
            this.animations.splice(index, 1);
        }

        if (this.animations.length >= 1) {
            this.animations[0].animate();
        };
    }
    
    public selectedColorChanged(selectedColor: number | null) {
        if(!this.bga.players.isCurrentPlayerActive() || this.gamedatas.gamestate.name !== 'chooseAction') {
            return;
        }

        const args = this.gamedatas.gamestate.args as EnteringChooseActionArgs;
        const possibleRoutes = args.possibleRouteIds.map(routeId => this.getMap().routes[routeId]);
        if (selectedColor === null || selectedColor === 0) {
            this.map.setSelectableRoutes(true, possibleRoutes);
        } else {
            this.map.setSelectableRoutes(true, possibleRoutes.filter(route => route.color === selectedColor || route.color === 0));
        }
    }

    /** 
     * Apply destination selection (initial objectives).
     */ 
    public chooseInitialDestinations() {
        const destinationsIds = this.destinationSelection.getSelectedDestinationsIds();

        this.bga.actions.performAction('actChooseInitialDestinations', {
            destinationsIds: destinationsIds.join(',')
        });
    }

    /** 
     * Pick destinations.
     */ 
    public drawDestinations() {
        const args = this.gamedatas.gamestate.args;
        if (this.gamedatas.gamestate.name === 'chooseAction' && args.legendaryCharacter === 4 && typeof args.legendaryCharacterState === 'string' && args.legendaryCharacterState.startsWith('using:')) {
            return;
        }
        const confirmation = this.bga.userPreferences.get(206) !== 2;

        if (confirmation && this.gamedatas.gamestate.args.maxDestinationsPick) {
            this.bga.dialogs.confirmation( _('Are you sure you want to take new destinations?')).then(result => {
                if (result) {
                    this.bga.actions.performAction('actDrawDestinations');
                }
            }); 
        } else {
            this.bga.actions.performAction('actDrawDestinations');
        }
    }

    /** 
     * Apply destination selection (additional objectives).
     */ 
    public chooseAdditionalDestinations() {
        const destinationsIds = this.destinationSelection.getSelectedDestinationsIds();

        this.bga.actions.performAction('actChooseAdditionalDestinations', {
            destinationsIds: destinationsIds.join(',')
        });
    }

    /** 
     * Pick hidden train car(s).
     */ 
    public onHiddenTrainCarDeckClick(number: number) {
        const args = this.gamedatas.gamestate.args;
        if (this.gamedatas.gamestate.name === 'chooseAction' && args.legendaryCharacter === 4 && typeof args.legendaryCharacterState === 'string' && args.legendaryCharacterState.startsWith('using:')) {
            return;
        }
        const action = this.gamedatas.gamestate.name === 'drawSecondCard' ? 'actDrawSecondDeckCard' : 'actDrawDeckCards';
        
        this.bga.actions.performAction(action, {
            number
        });
    }

    /** 
     * Pick visible train car.
     */ 
    public onVisibleTrainCarCardClick(id: number) {
        const args = this.gamedatas.gamestate.args;
        if (this.gamedatas.gamestate.name === 'chooseAction' && args.legendaryCharacter === 4 && typeof args.legendaryCharacterState === 'string' && args.legendaryCharacterState.startsWith('using:')) {
            return;
        }
        const action = this.gamedatas.gamestate.name === 'drawSecondCard' ? 'actDrawSecondTableCard' : 'actDrawTableCard';

        this.bga.actions.performAction(action, {
            id
        });
    }

    private isFastEndScoring() {
        return this.bga.userPreferences.get(208) == 2;
    }

    private getNotificationRoutes(routeIds: number[] | null): Route[] | null {
        return routeIds === null || routeIds === undefined ? null : routeIds.map(routeId => this.getMap().routes[routeId]);
    }

    private getDestinationFromReference(reference: DestinationReference, location: string, locationArg: number): Destination {
        return {
            ...this.getMap().destinations[reference.type][reference.type_arg],
            ...reference,
            location,
            location_arg: locationArg,
        };
    }

    private getNotificationDestination(args: NotifDestinationCompletedArgs | NotifScoreDestinationArgs): Destination {
        return this.getDestinationFromReference({
            id: args.destinationId,
            type: args.destinationType,
            type_arg: args.destinationTypeArg,
        }, 'hand', args.playerId);
    }

    ///////////////////////////////////////////////////
    //// Reaction to cometD notifications

    /*
        setupNotifications:

        In this method, you associate each of your game notifications with your local method to handle it.

        Note: game notification names correspond to "notify->all" and "notify->player" calls in
                your azul.game.php file.

    */
    setupNotifications() {
        //console.log( 'notifications subscriptions setup' );

        const skipEndOfGameAnimations = this.isFastEndScoring();

        const notifs = [
            ['setPlayerCounter', 1],
            ['setPlayerCounterAll', 1],
            ['newCardsOnTable', ANIMATION_MS],
            ['claimedRoute', ANIMATION_MS],
            ['addMountainTrains', 1],
            ['builtStation', ANIMATION_MS],
            ['cityMarkerPlaced', 1],
            ['alvinUpdated', 1],
            ['destinationCompleted', ANIMATION_MS],
            ['points', 1],
            ['destinationsPicked', 1],
            ['trainCarPicked', ANIMATION_MS],
            ['ferryCardDrawn', 1],
            ['stockShareTaken', 1],
            ['trackPiecePlaced', 1],
            ['technologyCardBought', 1],
            ['technologyCardReturned', 1],
            ['technologyCardsExpired', 1],
            ['freeTunnel', 2000],
            ['highlightVisibleLocomotives', 1000],
            ['notEnoughTrainCars', 1],
            ['lastTurn', 1],
            ['bestScore', 1],
            ['chooseCharacter', 1],
            ['useCharacter', 1],
            ['discardDestination', skipEndOfGameAnimations ? 1 : ANIMATION_MS],
            ['scoreDestination', skipEndOfGameAnimations ? 1 : 2000],
            ['longestPath', skipEndOfGameAnimations ? 1 : 2000],
            ['mostConnectedCities', skipEndOfGameAnimations ? 1 : 2000],
            ['longestPathWinner', skipEndOfGameAnimations ? 1 : 1500],
            ['globetrotterWinner', skipEndOfGameAnimations ? 1 : 1500],
            ['mostConnectedCitiesWinner', skipEndOfGameAnimations ? 1 : 1500],
            ['bonusCardWinners', skipEndOfGameAnimations ? 1 : 1500],
            ['remainingStations', skipEndOfGameAnimations ? 1 : 1500],
            ['mandalaCount', skipEndOfGameAnimations ? 1 : ANIMATION_MS],
            ['scoreDestinationGrandTour', skipEndOfGameAnimations ? 1 : 2000],
            ['bulletTrainBonus', skipEndOfGameAnimations ? 1 : ANIMATION_MS],
            ['regionsBonus', skipEndOfGameAnimations ? 1 : ANIMATION_MS],
            ['highlightWinnerScore', 1],
        ];

        notifs.forEach((notif) => {
            dojo.subscribe(notif[0], this, `notif_${notif[0]}`);
            (this.bga.gameui as any).notifqueue.setSynchronous(notif[0], notif[1]);
        });

        (this.bga.gameui as any).notifqueue.setIgnoreNotificationCheck('trainCarPicked', (notif: Notif<NotifTrainCarsPickedArgs>) => 
            notif.args.playerId == this.getPlayerId() && !notif.args.cards
        );
    }

    /** 
     * Update player score.
     */ 
    notif_points(notif: Notif<NotifPointsArgs>) {
        this.setPoints(notif.args.playerId, notif.args.points);
        this.endScore?.setPoints(notif.args.playerId, notif.args.points);
    }

    /** 
     * Update player destinations.
     */ 
    notif_destinationsPicked(notif: Notif<NotifDestinationsPickedArgs>) {
        this.destinationCardCounters[notif.args.playerId].toValue(notif.args.number);
        const destinationReferences = notif.args.destinations;
        if (destinationReferences) {
            const destinations = destinationReferences.map(destination =>
                this.getDestinationFromReference(destination, 'hand', notif.args.playerId)
            );
            this.playerTable.addDestinations(destinations, this.destinationSelection.destinations);
        } else {
            this.trainCarSelection.moveDestinationCardToPlayerBoard(notif.args.playerId, notif.args.count);
        }
        this.trainCarSelection.setDestinationCount(notif.args.remainingDestinationsInDeck);
    }

    /** 
     * Update player train cars.
     */ 
    notif_trainCarPicked(notif: Notif<NotifTrainCarsPickedArgs>) {
        this.trainCarCardCounters[notif.args.playerId].incValue(notif.args.number);
        if (notif.args.playerId == this.getPlayerId()) {
            const cards = notif.args.cards;
            this.playerTable.addTrainCars(cards, this.trainCarSelection.getStockElement(notif.args.origin));
        } else {
            this.trainCarSelection.moveTrainCarCardToPlayerBoard(notif.args.playerId, notif.args.origin, notif.args.number);
        }
        this.trainCarSelection.setTrainCarCount(notif.args.remainingTrainCarsInDeck);
    }

    notif_ferryCardDrawn(notif: Notif<NotifFerryCardDrawnArgs>) {
        this.ferryCardCounters[notif.args.playerId]?.toValue(notif.args.ferryCardsCount);
    }

    notif_stockShareTaken(notif: Notif<NotifStockShareTakenArgs>) {
        this.map.stockShareTaken(notif.args);
    }

    notif_trackPiecePlaced(notif: Notif<{routeId: number; color: number; length: number; remainingCount: number}>) {
        const { routeId, color, length, remainingCount } = notif.args;
        this.gamedatas.mapSpecificData.remainingTrackPieces[color][length] = remainingCount;
        this.map.setRemainingTrackPieceCount(color, length, remainingCount);
        (this.gamedatas.mapSpecificData.placedTrackPieces ??= {})[routeId] = color;
        this.map.placeTrackPiece(routeId, color);
    }

    notif_technologyCardBought(notif: Notif<NotifTechnologyCardBoughtArgs>) {
        const { playerId, type, remainingCount, removeCards } = notif.args;
        this.trainCarCardCounters[playerId].incValue(-removeCards.length);
        if (playerId === this.getPlayerId()) {
            this.playerTable.removeCards(removeCards);
        }
        this.map.technologyCardBought(playerId, type, remainingCount);
    }

    notif_technologyCardReturned(notif: Notif<{playerId: number; type: number; remainingCount: number}>) {
        this.map.technologyCardReturned(notif.args.playerId, notif.args.type, notif.args.remainingCount);
    }

    notif_technologyCardsExpired(notif: Notif<NotifTechnologyCardsExpiredArgs>) {
        this.map.technologyCardsExpired(notif.args.types);
    }

    /** 
     * Update visible cards.
     */ 
    notif_newCardsOnTable(notif: Notif<NotifNewCardsOnTableArgs>) {
        if (notif.args.locomotiveRefill) {
            this.bga.sounds.play(`clear-train-car-cards`);
            this.bga.gameui.disableNextMoveSound();
        }

        this.trainCarSelection.setNewCardsOnTable(notif.args.spotsCards, true);
        this.trainCarSelection.setTrainCarCount(notif.args.remainingTrainCarsInDeck);
    }

    /**
     * Animate the 3 visible locomotives (bump) before they are replaced.
     */ 
    notif_highlightVisibleLocomotives() {
        this.trainCarSelection.highlightVisibleLocomotives();
    }

    /** 
     * Update claimed routes.
     */ 
    notif_claimedRoute(notif: Notif<NotifClaimedRouteArgs>) {
        const playerId = notif.args.playerId;
        const routeId = notif.args.routeId;

        if (notif.args.returnedTrackPiece) {
            const { color, length, remainingCount } = notif.args.returnedTrackPiece;
            this.gamedatas.mapSpecificData.remainingTrackPieces[color][length] = remainingCount;
            this.map.setRemainingTrackPieceCount(color, length, remainingCount);
            delete this.gamedatas.mapSpecificData.placedTrackPieces[routeId];
            this.map.removeTrackPiece(routeId);
        }

        this.trainCarCardCounters[playerId].incValue(-notif.args.removeCards.length);
        this.trainCarCounters[playerId].toValue(notif.args.remainingTrainCars);
        this.map.setClaimedRoutes([{
            playerId: notif.args.claimWithBulletTrain ? -1 : playerId,
            routeId,
            shiftIndex: notif.args.shiftIndex,
        }], playerId, notif.args.shifted ?? false);
        if (playerId == this.getPlayerId()) {
            this.playerTable.removeCards(notif.args.removeCards);
        }
        if (notif.args.remainingBulletTrains ?? undefined !== undefined) {
            this.map.setRemainingBulletTrains(notif.args.remainingBulletTrains);
        }
        if (notif.args.bulletTrainPosition ?? undefined !== undefined) {
            this.map.setBulletTrainPosition(playerId, notif.args.bulletTrainPosition);
        }
        if (notif.args.ferryCardsCount !== undefined) {
            this.ferryCardCounters[playerId]?.toValue(notif.args.ferryCardsCount);
        }
    }

    notif_addMountainTrains(notif: Notif<NotifAddMountainTrainsArgs>) {
        const playerId = notif.args.playerId;

        this.trainCarCounters[playerId].toValue(notif.args.remainingTrainCars);
        this.map.setMountainTrains(playerId, notif.args.mountainCars); 
    }

    /** 
     * Update placed city markers.
     */ 
    notif_cityMarkerPlaced(notif: Notif<NotifCityMarkerPlacedArgs>) {
        const { playerId, cityId, remainingCityMarkers } = notif.args;
        this.map.setPlacedCityMarkers([{ playerId, cityId }]);
        this.cityMarkerCounters[playerId].toValue(remainingCityMarkers);
        this.gamedatas.players[playerId].remainingCityMarkers = remainingCityMarkers;
        this.gamedatas.placedCityMarkers.push({ playerId, cityId });
        if (notif.args.removeCards) {
            this.trainCarCardCounters[playerId].incValue(-notif.args.removeCards.length);
            if (playerId == this.getPlayerId()) {
                this.playerTable.removeCards(notif.args.removeCards);
            }
        }
    }

    notif_alvinUpdated(notif: Notif<{alvin: MapSpecificData['alvin']}>) {
        this.gamedatas.mapSpecificData.alvin = notif.args.alvin;
        this.map.setAlvin(notif.args.alvin);
    }

    /** Update built stations. */
    notif_builtStation(notif: Notif<NotifBuiltStationArgs>) {
        const playerId = notif.args.playerId;
        const cityId = notif.args.cityId;

        this.trainCarCardCounters[playerId].incValue(-notif.args.removeCards.length);
        this.stationCounters[playerId].incValue(-1);
        this.map.setBuiltStations([{
            playerId,
            cityId
        }], playerId);
        if (playerId == this.getPlayerId()) {
            this.playerTable.removeCards(notif.args.removeCards);

            document.getElementById('stations-information-button').classList.add('visible');
        }
    }

    /** 
     * Mark a destination as complete.
     */ 
    notif_destinationCompleted(notif: Notif<NotifDestinationCompletedArgs>) {
        const destination = this.getNotificationDestination(notif.args);
        const destinationRoutes = this.getNotificationRoutes(notif.args.destinationRouteIds);
        this.completedDestinationsCounter.incValue(1);
        this.gamedatas.completedDestinations.push(destination);
        this.playerTable.markDestinationComplete(destination, destinationRoutes ?? undefined, notif.args.stationCityIds);

        this.bga.sounds.play(`completed-in-game`);
        this.bga.gameui.disableNextMoveSound();
    }

    /** 
     * Show the 3 cards when attempting a tunnel (case withno extra cards required, play automatically).
     */ 
    notif_freeTunnel(notif: Notif<NotifFreeTunnelArgs>) {
        if (this.bga.gameui.bgaAnimationsActive()) {
            this.trainCarSelection.showTunnelCards(notif.args.tunnelCards);
            setTimeout(() => this.trainCarSelection.showTunnelCards([]), 2000);
        }
    }
    
    /** 
     * Show an error message and animate train car counter to show the player can't take the route because he doesn't have enough train cars left.
     */ 
    notif_notEnoughTrainCars() {
        this.bga.dialogs.showMessage(_("Not enough train cars left to claim the route."), 'error');
        const animatedElement = document.getElementById(`train-car-counter-${this.getPlayerId()}-wrapper`);
        animatedElement.classList.remove('animate-low-count');
        setTimeout(() => animatedElement.classList.add('animate-low-count'), 1);

        if (document.getElementById(`confirmRouteClaim-button`)) {
            this.chooseActionState.cancelRouteClaim();
        } else {            
            document.querySelectorAll(`[id^="claimRouteWithColor_button"]`).forEach(button => button.parentElement?.removeChild(button));
        }
    }
    
    /** 
     * Show last turn banner.
     */ 
    notif_lastTurn(animate: boolean = true) {
        this.bga.gameArea.addLastTurnBanner(_("This is the final round!"));
    }
    
    /** 
     * Save best score for end score animations.
     */ 
    notif_bestScore(notif: Notif<NotifBestScoreArgs>) {
        this.gamedatas.bestScore = notif.args.bestScore;
        this.endScore?.setBestScore(notif.args.bestScore);
    }

    /**
     * Remove destinations discarded by Irene Adler before end scoring.
     */
    notif_discardDestination(notif: Notif<NotifDiscardDestinationArgs>) {
        const { playerId, destinationId } = notif.args;
        this.destinationCardCounters[playerId].incValue(-1);
        if (playerId === this.bga.players.getCurrentPlayerId()) {
            this.playerTable?.removeDestination(destinationId);
        }
    }

    /** 
     * Animate a destination for end score. 
     */ 
    notif_scoreDestination(notif: Notif<NotifScoreDestinationArgs>) {
        const playerId = notif.args.playerId;
        const player = this.gamedatas.players[playerId];
        const destination = this.getNotificationDestination(notif.args);
        const destinationRoutes = this.getNotificationRoutes(notif.args.destinationRouteIds);
        this.endScore?.scoreDestination(playerId, destination, destinationRoutes, notif.args.stationCityIds, this.isFastEndScoring());
        if (destinationRoutes) {
            player.completedDestinations.push(destination);
        } else {
            player.uncompletedDestinations.push(destination);
            document.getElementById(`destination-card-${destination.id}`)?.classList.add('uncompleted');
        }
        this.endScore?.updateDestinationsTooltip(player);
    }

    /** 
     * Add Globetrotter badge for end score.
     */ 
    notif_globetrotterWinner(notif: Notif<NotifBadgeArgs>) {
        this.endScore?.setGlobetrotterWinner(notif.args.playerId, notif.args.length);
    }

    notif_bonusCardWinners(notif: Notif<NotifBonusCardWinnersArgs>) {
        const animate = !this.isFastEndScoring();
        for (const playerId of notif.args.playerIds) {
            this.endScore?.setBonusCardWinner(playerId, notif.args.bonusCardType, animate);
        }
    }

    /** 
     * Animate longest path for end score.
     */ 
    notif_longestPath(notif: Notif<NotifLongestPathArgs>) {
        this.endScore?.showLongestPath(this.gamedatas.players[notif.args.playerId].color, this.getNotificationRoutes(notif.args.routeIds) ?? [], notif.args.length, this.isFastEndScoring());
    }

    notif_mostConnectedCities(notif: Notif<NotifMostConnectedCitiesArgs>) {
        this.endScore?.showMostConnectedCities(this.gamedatas.players[notif.args.playerId].color, this.getNotificationRoutes(notif.args.routeIds) ?? [], notif.args.connectedCities, notif.args.cities, this.isFastEndScoring());
    }

    /** 
     * Add Mandala count for end score.
     */ 
    notif_mandalaCount(notif: Notif<NotifBadgeArgs>) {
        this.endScore?.setMandalaCount(notif.args.playerId, notif.args.length);
    }

    /** Show Bullet Train progression for end scoring. */
    notif_bulletTrainBonus(notif: Notif<NotifBulletTrainBonusArgs>) {
        this.endScore?.setBulletTrainCount(notif.args.playerId, notif.args.position);
    }

    /** Show the Regions Bonus during end scoring. */
    notif_regionsBonus(notif: Notif<NotifRegionsBonusArgs>) {
        this.endScore?.setRegionsCount(notif.args.playerId, notif.args.regionsCount);
    }

    /** 
     * Animate mandala routes for end score.
     */ 
    notif_scoreDestinationGrandTour(notif: Notif<NotifMandalaRoutesArgs>) {
        this.endScore?.showMandalaRoutes(this.getNotificationRoutes(notif.args.routeIds) ?? [], notif.args.cityIds, this.isFastEndScoring());
    }

    /** 
     * Add longest path badge for end score.
     */ 
    notif_longestPathWinner(notif: Notif<NotifBadgeArgs>) {
        this.endScore?.setLongestPathWinner(notif.args.playerId, notif.args.length);
    }

    notif_mostConnectedCitiesWinner(notif: Notif<NotifBadgeArgs>) {
        this.endScore?.setMostConnectedCitiesWinner(notif.args.playerId, notif.args.length);
    }

    /** 
     * Animate remaining stations for end score.
     */ 
    notif_remainingStations(notif: Notif<NotifRemainingStationsArgs>) {
        this.endScore?.showRemainingStations(this.gamedatas.players[notif.args.playerId].color, notif.args.remainingStations, this.isFastEndScoring());
    }

    /** 
     * Highlight winner for end score.
     */ 
    notif_highlightWinnerScore(notif: Notif<NotifLongestPathArgs>) {
        this.endScore?.highlightWinnerScore(notif.args.playerId);

        this.bga.sounds.play(`scoring-end`);
        this.bga.gameui.disableNextMoveSound();
    }

    notif_chooseCharacter(notif: Notif<NotifChooseCharacterArgs>) {
        const { playerId, character } = notif.args;
        
        this.setCharacter(playerId, character);
    }

    notif_useCharacter(notif: Notif<NotifChooseCharacterArgs>) {
        const { playerId } = notif.args;
        
        const elem = document.getElementById(`legendary-character-card-wrapper-${playerId}`)?.querySelector('[data-character]') as HTMLDivElement;
        if (elem) {
            elem.dataset.character = '0';
        }
    }

    private setCharacter(playerId: number, character: number, legendaryCharacterState?: string) {
        const pp = this.bga.playerPanels.getElement(playerId);
        if (!pp.querySelector('.legendary-character-card')) {
            const id = `legendary-character-card-${character}-pp-thumbnail`;
            const used = legendaryCharacterState?.startsWith('used');
            pp.querySelector('.counters').insertAdjacentHTML('beforeend', `
                <div id="legendary-character-card-wrapper-${playerId}" class="legendary-character-card-wrapper">${this.legendaryCharacterManager.getCardHTML((character !== 3 && used ? 0 : character), { id, text: false })}</div>
            `);
            this.setTooltip(`legendary-character-card-wrapper-${playerId}`, this.legendaryCharacterManager.getTooltipHTML(character));
            document.getElementById(id).addEventListener('click', () => this.showCharacterPopin(character));
        }
    }

    private showCharacterPopin(character: number) {
        const myDlg = new ebg.popindialog();
        myDlg.create('characterPopin');
        //myDlg.setTitle(this.getScenarioName(scenario));
        myDlg.setContent(this.legendaryCharacterManager.getCardHTML(character, {}));
        myDlg.show();
    }

    public bgaFormatText(log: string, args: any) {
        try {
            if (log && args && !args.processed) {
                if (typeof args.color == 'number') {
                    args.color = `<div class="train-car-color icon" data-color="${args.color}"></div>`;
                }
                if (typeof args.colors == 'object') {
                    args.colors = args.colors.map(color => `<div class="train-car-color icon" data-color="${color}"></div>`).join('');
                }
                if (Array.isArray(args.stockShares)) {
                    args.stockShares = args.stockShares.map(type => `<div class="icon stock-share" data-type="${type}"></div>`).join('');
                }

                if (typeof args.table === 'string') {
                    const playerIdsByName = new Map<string, number>();
                    this.gamedatas.playerorder.forEach(playerId => {
                        const player = this.bga.players.getPlayerById(playerId);
                        playerIdsByName.set(player.name, Number(player.id));
                    });
                    args.table = args.table.replace(/<td>([^<]*)<\/td>/g, (cell, name) => {
                        const playerId = playerIdsByName.get(name);
                        return playerId === undefined ? cell : `<td>${this.bga.players.getFormattedPlayerName(playerId)}</td>`;
                    });
                }

                // make cities names in bold 
                ['from', 'to', 'count', 'extraCards', 'pickedCards', 'character_name', 'company_name', 'technology_name', 'bonus_name', 'piece_color'].forEach(field => {
                    if (args[field] !== null && args[field] !== undefined && args[field][0] != '<') {
                        args[field] = `<strong>${_(args[field])}</strong>`;
                    }
                });

                ['you', 'actplayer', 'player_name'].forEach(field => {
                    if (typeof args[field] === 'string' && args[field].indexOf('text-shadow') === -1) {
                        args[field] = args[field].replace(/#(ffed00|ffffff);/gi, '$& text-shadow: 0 0 1px black, 0 0 2px black, 0 0 3px black;');
                    }
                });
            }
        } catch (e) {
            console.error(log,args,"Exception thrown", e.stack);
        }
        return { log, args };
    }

    private createRulesPopin()  {
        const url = this.gamedatas.map.multilingualPdfRulesUrl;
        let html = `
        <div id="popin_showMapRulebook_container" class="tickettoride_popin_container">
            <div id="popin_showMapRulebook_underlay" class="tickettoride_popin_underlay"></div>
                <div id="popin_showMapRulebook_wrapper" class="tickettoride_popin_wrapper">
                <div id="popin_showMapRulebook" class="tickettoride_popin">
                    <a id="popin_showMapRulebook_close" class="closeicon"><i class="fa fa-times fa-2x" aria-hidden="true"></i></a>
                                
                    <h2>${_('Rules differences')}</h2>
                    <div id="playermat-container-modal">
                        ${this.gamedatas.map.rulesDifferences ? `
                            <ul>
                                ${this.gamedatas.map.rulesDifferences.map(line => `<li>${_(line)}</li>`).join('')}
                            </ul>
                        ` : ''}
                    
                        ${url ? `
                        <p class="block-buttons">
                            ${_('Multilingual rulebook:')}
                            `/*<button id="show-rulebook" style="width: auto;" class="bgabutton bgabutton_blue">${_('Show rulebook')}</button>*/+`
                            <a href="${url}" target="_blank" class="bgabutton bgabutton_blue">${_('Open rulebook in a new tab')}</a>
                        </p>
                        <div id="rulebook-iframe"></div>
                        ` : ''}
                    </div>
                </div>
            </div>
        </div>`;
        document.body.insertAdjacentHTML('beforeend', html);

        document.getElementById(`popin_showMapRulebook_close`).addEventListener(`click`, () => this.closePopin());
        document.getElementById(`popin_showMapRulebook_underlay`).addEventListener(`click`, () => this.closePopin());

        /*if (url) {
            document.getElementById(`show-rulebook`).addEventListener(`click`, () => this.viewRulebook(url));
        }*/
    }

    private closePopin() {
        document.getElementById('popin_showMapRulebook_container').remove();
    }
}
