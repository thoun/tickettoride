/**
 * Animation with highlighted wagons.
 */
class WagonsAnimation {
    constructor(game, destinationRoutes, stationCityIds = []) {
        this.game = game;
        this.highlightedPieces = [];
        this.zoom = this.game.getZoom();
        this.shadowDiv = document.getElementById('map-destination-highlight-shadow');
        destinationRoutes?.forEach(route => this.highlightedPieces.push(...Array.from(document.querySelectorAll(`[id^="wagon-route${route.id}-space"]`))));
        stationCityIds.forEach(cityId => {
            const station = document.getElementById(`station${cityId}`);
            if (station) {
                this.highlightedPieces.push(station);
            }
        });
    }
    setWagonsVisibility(visible) {
        this.shadowDiv.dataset.visible = visible ? 'true' : 'false';
        this.highlightedPieces.forEach(piece => piece.classList.toggle('highlight', visible));
    }
}

/**
 * Destination animation : destination slides over the map, wagons used by destination are highlighted, destination is mark "done" or "uncomplete", and card slides back to original place.
 */
class DestinationCompleteAnimation extends WagonsAnimation {
    constructor(game, destination, destinationRoutes, fromId, toId, actions, state, initialSize = 1, stationCityIds = []) {
        super(game, destinationRoutes, stationCityIds);
        this.destination = destination;
        this.fromId = fromId;
        this.toId = toId;
        this.actions = actions;
        this.state = state;
        this.initialSize = initialSize;
    }
    animate() {
        return new Promise(resolve => {
            const fromBR = document.getElementById(this.fromId).getBoundingClientRect();
            document.getElementById('map').insertAdjacentHTML('beforeend', `
            <div id="animated-destination-card-${this.destination.id}" class="destination-card" style="${this.getCardPosition(this.destination)}${getBackgroundInlineStyleForDestination(this.game.getMap(), this.destination)}"></div>
            `);
            const noMask = Array.isArray(this.destination.to);
            const card = document.getElementById(`animated-destination-card-${this.destination.id}`);
            if (noMask) {
                card.classList.add('no-mask');
            }
            this.actions.start?.(this.destination);
            const cardBR = card.getBoundingClientRect();
            const x = (fromBR.x - cardBR.x) / this.zoom;
            const y = (fromBR.y - cardBR.y) / this.zoom;
            card.style.transform = `translate(${x}px, ${y}px) scale(${this.initialSize})`;
            this.setWagonsVisibility(true);
            this.game.setSelectedDestination(this.destination, true);
            setTimeout(() => {
                card.classList.add('animated');
                card.style.transform = ``;
                this.markComplete(card, cardBR, resolve, noMask);
            }, 100);
        });
    }
    markComplete(card, cardBR, resolve, noMask) {
        setTimeout(() => {
            if (noMask) {
                card.classList.add('no-mask');
            }
            card.classList.add(this.state);
            this.actions.change?.(this.destination);
            setTimeout(() => {
                const toBR = document.getElementById(this.toId).getBoundingClientRect();
                const x = (toBR.x - cardBR.x) / this.zoom;
                const y = (toBR.y - cardBR.y) / this.zoom;
                card.style.transform = `translate(${x}px, ${y}px) scale(${this.initialSize})`;
                setTimeout(() => this.endAnimation(resolve, card), 500);
            }, 500);
        }, 750);
    }
    endAnimation(resolve, card) {
        this.setWagonsVisibility(false);
        this.game.setSelectedDestination(this.destination, false);
        resolve(this);
        this.game.endAnimation(this);
        this.actions.end?.(this.destination);
        card.parentElement.removeChild(card);
    }
    getCardPosition(destination) {
        if (Array.isArray(destination.to)) {
            const from = this.game.getMap().cities[destination.from];
            return `left: ${from.x - CARD_WIDTH / 2}px; top: ${from.y - CARD_HEIGHT / 2}px;`;
        }
        else {
            const positions = [destination.from, destination.to].map(cityId => this.game.getMap().cities[cityId]);
            let x = (positions[0].x + positions[1].x) / 2;
            let y = (positions[0].y + positions[1].y) / 2;
            return `left: ${x - CARD_WIDTH / 2}px; top: ${y - CARD_HEIGHT / 2}px;`;
        }
    }
}

const IMAGE_ITEMS_PER_ROW = 10;
/**
 * Player's destination cards.
 */
class PlayerDestinations {
    constructor(game, player, destinations, completedDestinations) {
        this.game = game;
        /** Highlighted destination on the map */
        this.selectedDestination = null;
        /** Destinations in "to do" column */
        this.destinationsTodo = [];
        /** Destinations in "done" column */
        this.destinationsDone = [];
        this.playerId = Number(player.id);
        let html = `
        <div id="player-table-${player.id}-destinations-todo" class="player-table-destinations-column todo"></div>
        <div id="player-table-${player.id}-destinations-done" class="player-table-destinations-column done">
            <div id="stations-information-button">
                <i class="fa fa-info-circle" aria-hidden="true"></i>
            </div>
        </div>
        `;
        document.getElementById(`player-table-${player.id}-destinations`).insertAdjacentHTML('beforeend', html);
        this.addDestinations(destinations);
        destinations.filter(destination => completedDestinations.some(d => d.id == destination.id)).forEach(destination => this.markDestinationComplete(destination));
        // highlight the first "to do" destination
        this.activateNextDestination(this.destinationsTodo);
        if (this.game.getMap().stations !== null) {
            if (player.remainingStations < this.game.getMap().stations) {
                document.getElementById('stations-information-button').classList.add('visible');
            }
            document.getElementById(`stations-information-button`).addEventListener('click', () => {
                const stationsInformationsDialog = new ebg.popindialog();
                stationsInformationsDialog.create('stationsInformationsDialog');
                stationsInformationsDialog.setTitle(_("Destinations with stations"));
                stationsInformationsDialog.setMaxWidth(500);
                // Show the dialog
                stationsInformationsDialog.setContent(`
                    ${_("When the game ends, the stations will automatically be used on the tickets scoring the most points.")}<br>
                    ${_("This means that destinations using stations will not be marked as complete until the end of the game.")}<br><br>
                    <button id="stationsInformationsDialog-close-button" class="bgabutton bgabutton_blue">${_("Close")}</button>
                `);
                stationsInformationsDialog.show();
                document.getElementById(`stationsInformationsDialog-close-button`).addEventListener('click', event => {
                    event.preventDefault();
                    stationsInformationsDialog.destroy();
                });
            });
        }
    }
    /**
     * Add destinations to player's hand.
     */
    addDestinations(destinations, originStock) {
        const supportsHover = window.matchMedia('(hover: hover)').matches;
        destinations.forEach(destination => {
            let html = `
            <div id="destination-card-${destination.id}" class="destination-card" style="${getBackgroundInlineStyleForDestination(this.game.getMap(), destination)}"></div>
            `;
            document.getElementById(`player-table-${this.playerId}-destinations-todo`).insertAdjacentHTML('beforeend', html);
            const card = document.getElementById(`destination-card-${destination.id}`);
            setupDestinationCardDiv(this.game, card, destination.type * 1000 + destination.type_arg);
            /*
            Can't add a tooltip, because showing a tooltip will mess with the hover effect.
            const DESTINATIONS = this.getDestinations(game);
            const destinationInfos = DESTINATIONS.find(d => d.id == destination.type_arg);
            this.game.setTooltip(`destination-card-${destination.id}`, `
                <div>${dojo.string.substitute(_('${from} to ${to}'), {from: this.game.getCityName(destinationInfos.from), to: this.game.getCityName(destinationInfos.to)})}, ${destinationInfos.points} ${_('points')}</div>
                <div class="destination-card" style="${getBackgroundInlineStyleForDestination(destination)}"></div>
            `);*/
            card.addEventListener('click', () => {
                if (!supportsHover) {
                    this.game.setTemporaryHighligthedDestination(destination);
                }
                this.activateNextDestination(this.destinationsDone.some(d => d.id == destination.id) ? this.destinationsDone : this.destinationsTodo);
            });
            // highlight destination's cities on the map, on mouse over
            if (supportsHover) {
                card.addEventListener('mouseenter', () => this.game.setHighligthedDestination(destination));
                card.addEventListener('mouseleave', () => this.game.setHighligthedDestination(null));
            }
            if (originStock) {
                this.addAnimationFrom(card, document.getElementById(`${originStock.container_div.id}_item_${destination.id}`));
            }
        });
        originStock?.removeAll();
        this.destinationsTodo.push(...destinations);
        this.destinationColumnsUpdated();
    }
    /**
     * Remove a destination from the player's hand.
     */
    removeDestination(destinationId) {
        const todoIndex = this.destinationsTodo.findIndex(d => d.id == destinationId);
        if (todoIndex !== -1) {
            this.destinationsTodo.splice(todoIndex, 1);
        }
        const doneIndex = this.destinationsDone.findIndex(d => d.id == destinationId);
        if (doneIndex !== -1) {
            this.destinationsDone.splice(doneIndex, 1);
        }
        const card = document.getElementById(`destination-card-${destinationId}`);
        if (card) {
            card.parentElement?.removeChild(card);
        }
        if (this.selectedDestination?.id == destinationId) {
            this.activateNextDestination(this.destinationsTodo.length > 0 ? this.destinationsTodo : this.destinationsDone);
            return;
        }
        this.destinationColumnsUpdated();
    }
    /**
     * Mark destination as complete (place it on the "complete" column).
     */
    markDestinationCompleteNoAnimation(destination) {
        const index = this.destinationsTodo.findIndex(d => d.id == destination.id);
        if (index !== -1) {
            this.destinationsTodo.splice(index, 1);
        }
        this.destinationsDone.push(destination);
        const card = document.getElementById(`destination-card-${destination.id}`);
        document.getElementById(`player-table-${this.playerId}-destinations-done`).appendChild(card);
        if (Array.isArray(destination.to)) {
            card.classList.add('no-mask');
        }
        this.destinationColumnsUpdated();
    }
    /**
     * Add an animation to mark a destination as complete.
     */
    markDestinationCompleteAnimation(destination, destinationRoutes, stationCityIds = []) {
        const newDac = new DestinationCompleteAnimation(this.game, destination, destinationRoutes, `destination-card-${destination.id}`, `destination-card-${destination.id}`, {
            start: d => document.getElementById(`destination-card-${d.id}`).classList.add('hidden-for-animation'),
            change: d => this.markDestinationCompleteNoAnimation(d),
            end: d => document.getElementById(`destination-card-${d.id}`).classList.remove('hidden-for-animation'),
        }, 'completed', 1, stationCityIds);
        this.game.addAnimation(newDac);
    }
    /**
     * Mark a destination as complete.
     */
    markDestinationComplete(destination, destinationRoutes, stationCityIds = []) {
        if (destinationRoutes && this.game.bga.gameui.bgaAnimationsActive()) {
            this.markDestinationCompleteAnimation(destination, destinationRoutes, stationCityIds);
        }
        else {
            this.markDestinationCompleteNoAnimation(destination);
        }
    }
    /**
     * Highlight another destination.
     */
    activateNextDestination(destinationList) {
        const oldSelectedDestination = this.selectedDestination;
        if (this.selectedDestination && destinationList.some(d => d.id == this.selectedDestination.id) && destinationList.length > 1) {
            destinationList.splice(destinationList.length, 0, ...destinationList.splice(0, 1));
        }
        this.selectedDestination = destinationList[0] ?? null;
        this.game.setActiveDestination(this.selectedDestination, oldSelectedDestination);
        document.getElementById(`player-table-${this.playerId}-destinations-todo`).classList.toggle('front', destinationList == this.destinationsTodo);
        document.getElementById(`player-table-${this.playerId}-destinations-done`).classList.toggle('front', destinationList == this.destinationsDone);
        this.destinationColumnsUpdated();
    }
    /**
     * Update destination cards placement when there is a change.
     */
    destinationColumnsUpdated() {
        const doubleColumn = this.destinationsTodo.length > 0 && this.destinationsDone.length > 0;
        const destinationsDiv = document.getElementById(`player-table-${this.playerId}-destinations`);
        const maxBottom = Math.max(this.placeCards(this.destinationsTodo, doubleColumn ? DESTINATION_CARD_SHIFT : 0), this.placeCards(this.destinationsDone));
        const height = `${maxBottom + CARD_HEIGHT}px`;
        destinationsDiv.style.height = height;
        document.getElementById(`player-table-${this.playerId}-train-cars`).style.height = height;
        this.game.setDestinationsToConnect(this.destinationsTodo);
    }
    /**
     * Place cards on a column.
     */
    placeCards(list, originalBottom = 0) {
        let maxBottom = 0;
        list.forEach((destination, index) => {
            const bottom = originalBottom + index * DESTINATION_CARD_SHIFT;
            const card = document.getElementById(`destination-card-${destination.id}`);
            card.parentElement.prepend(card);
            card.style.bottom = `${bottom}px`;
            if (bottom > maxBottom) {
                maxBottom = bottom;
            }
        });
        return maxBottom;
    }
    /**
     * Add an animation to the card (when it is created).
     */
    addAnimationFrom(card, from) {
        if (!this.game.bga.gameui.bgaAnimationsActive()) {
            return;
        }
        const destinationBR = card.getBoundingClientRect();
        const originBR = from.getBoundingClientRect();
        const deltaX = destinationBR.left - originBR.left;
        const deltaY = destinationBR.top - originBR.top;
        card.style.zIndex = '10';
        card.style.transition = `transform 0.5s linear`;
        const zoom = this.game.getZoom();
        card.style.transform = `translate(${-deltaX / zoom}px, ${-deltaY / zoom}px)`;
        setTimeout(() => card.style.transform = null);
        setTimeout(() => {
            card.style.zIndex = null;
            card.style.transition = null;
        }, 500);
    }
}

const CARD_WIDTH = 250;
const CARD_HEIGHT = 161;
const DESTINATION_CARD_SHIFT = 32;
function setupTrainCarCards(stock) {
    const trainCarsUrl = `${g_gamethemeurl}img/train-cards.jpg`;
    for (let type = 0; type <= 8; type++) {
        stock.addItemType(type, type, trainCarsUrl, type);
    }
}
function setupDestinationCards(map, stock) {
    const destinations = getDestinations(map);
    destinations.forEach(destination => {
        const file = `${g_gamethemeurl}img/${map.code}/destinations-${destination.type}-${destination.setTypeArg}.jpg`;
        stock.addItemType(destination.uniqueId, -1000 * destination.type + destination.typeArg, file, (destination.typeArg % 100) - 1);
    });
}
const TRACKBED = -1;
const GRAY = 0;
const PINK = 1;
const WHITE = 2;
const BLUE = 3;
const YELLOW = 4;
const ORANGE = 5;
const BLACK = 6;
const RED = 7;
const GREEN = 8;
function getColor(color, type) {
    switch (color) {
        case 0: return type == 'route' ? _('Gray') : _('Locomotive');
        case 1: return _('Pink');
        case 2: return _('White');
        case 3: return _('Blue');
        case 4: return _('Yellow');
        case 5: return _('Orange');
        case 6: return _('Black');
        case 7: return _('Red');
        case 8: return _('Green');
    }
}
function setupTrainCarCardDiv(cardDiv, cardTypeId) {
    cardDiv.title = getColor(Number(cardTypeId), 'train-car');
}
class DestinationCard {
    constructor(type, typeArg, from, to, points) {
        this.type = type;
        this.typeArg = typeArg;
        this.from = from;
        this.to = to;
        this.points = points;
        this.uniqueId = 1000 * type + typeArg;
        this.setTypeArg = Math.floor(typeArg / 100);
    }
}
function getDestinations(map) {
    const destinations = [];
    Object.entries(map.destinations).forEach(typeEntry => Object.entries(typeEntry[1]).forEach(destinationEntry => destinations.push(new DestinationCard(Number(typeEntry[0]), Number(destinationEntry[0]), destinationEntry[1].from, destinationEntry[1].to, destinationEntry[1].points))));
    return destinations;
}
function setupDestinationCardDiv(game, cardDiv, cardUniqueId) {
    const destinations = getDestinations(game.getMap());
    const destination = destinations.find(d => d.uniqueId == cardUniqueId);
    cardDiv.title = `${dojo.string.substitute(_('${from} to ${to}'), {
        from: game.getCityName(destination.from),
        to: Array.isArray(destination.to) ? destination.to.map(city => game.getCityName(city)).join(' / ') : game.getCityName(destination.to),
    })}, ${Array.isArray(destination.points) ? destination.points.join(' / ') : destination.points} ${_('points')}`;
}
function getBackgroundInlineStyleForDestination(map, destination) {
    const setTypeArg = Math.floor(destination.type_arg / 100);
    let file = `destinations-${destination.type}-${setTypeArg}.jpg`;
    const imagePosition = (destination.type_arg % 100) - 1;
    const row = Math.floor(imagePosition / IMAGE_ITEMS_PER_ROW);
    const xBackgroundPercent = (imagePosition - (row * IMAGE_ITEMS_PER_ROW)) * 100;
    const yBackgroundPercent = row * 100;
    return `background-image: url('${g_gamethemeurl}img/${map.code}/${file}'); background-position: -${xBackgroundPercent}% -${yBackgroundPercent}%;`;
}

// @ts-ignore
const [Stock] = await globalThis.importDojoLibs(["ebg/stock"]);
/**
 * Selection of new destinations.
 */
class DestinationSelection {
    /**
     * Init stock.
     */
    constructor(game, map) {
        this.game = game;
        this.visibleDestinations = [];
        const verticalMap = map.width < map.height;
        const DESTINATION_CARD_WIDTH = verticalMap ? CARD_HEIGHT : CARD_WIDTH;
        const DESTINATION_CARD_HEIGHT = verticalMap ? CARD_WIDTH : CARD_HEIGHT;
        // @ts-ignore
        this.destinations = new ebg.stock();
        this.destinations.setSelectionAppearance('class');
        this.destinations.selectionClass = 'selected';
        this.destinations.setSelectionMode(2);
        // @ts-ignore
        this.destinations.create(game.bga.gameui, document.getElementById(`destination-stock`), DESTINATION_CARD_WIDTH, DESTINATION_CARD_HEIGHT);
        this.destinations.onItemCreate = (cardDiv, cardUniqueId) => setupDestinationCardDiv(game, cardDiv, Number(cardUniqueId));
        this.destinations.image_items_per_row = 10;
        this.destinations.centerItems = true;
        // @ts-ignore
        this.destinations.item_margin = 20;
        // @ts-ignore
        dojo.connect(this.destinations, 'onChangeSelection', this, () => this.selectionChange());
        setupDestinationCards(map, this.destinations);
    }
    /**
     * Set visible destination cards.
     */
    setCards(destinations, minimumDestinations, visibleColors) {
        dojo.removeClass('destination-deck', 'hidden');
        const supportsHover = window.matchMedia('(hover: hover)').matches;
        this.visibleDestinations = destinations;
        destinations.forEach(destination => {
            this.destinations.addToStockWithId(destination.type * 1000 + destination.type_arg, '' + destination.id);
            const cardDiv = document.getElementById(`destination-stock_item_${destination.id}`);
            // when mouse hover destination, highlight it on the map
            if (supportsHover) {
                cardDiv.addEventListener('mouseenter', () => this.game.setHighligthedDestination(destination));
                cardDiv.addEventListener('mouseleave', () => this.game.setHighligthedDestination(null));
            }
            // when destinatin is selected, another highlight on the map
            cardDiv.addEventListener('click', () => {
                if (!supportsHover) {
                    this.game.setTemporaryHighligthedDestination(destination);
                }
            });
        });
        this.minimumDestinations = minimumDestinations;
        visibleColors.forEach((color, index) => {
            document.getElementById(`visible-train-cards-mini${index}`).dataset.color = '' + color;
        });
    }
    /**
     * Hide destination selector.
     */
    hide() {
        this.game.setHighligthedDestination(null);
        this.game.map.clearDestinationChoiceMarkers();
        this.destinations.removeAll();
        this.visibleDestinations = [];
        dojo.addClass('destination-deck', 'hidden');
    }
    /**
     * Get selected destinations ids.
     */
    getSelectedDestinationsIds() {
        return this.destinations.getSelectedItems().map(item => Number(item.id));
    }
    /**
     * Toggle activation of confirm selection buttons, depending on minimumDestinations.
     */
    selectionChange() {
        const selectedDestinationIds = new Set(this.destinations.getSelectedItems().map(item => Number(item.id)));
        this.visibleDestinations.forEach(destination => this.game.setSelectedDestination(destination, selectedDestinationIds.has(destination.id)));
        document.getElementById('chooseInitialDestinations_button')?.classList.toggle('disabled', this.destinations.getSelectedItems().length < this.minimumDestinations);
        document.getElementById('chooseAdditionalDestinations_button')?.classList.toggle('disabled', this.destinations.getSelectedItems().length < this.minimumDestinations);
    }
}

/**
 * Longest path animation : wagons used by longest path are highlighted, and length is displayed over the map.
 */
class LongestPathAnimation extends WagonsAnimation {
    constructor(game, routes, length, playerColor, actions) {
        super(game, routes);
        this.routes = routes;
        this.length = length;
        this.playerColor = playerColor;
        this.actions = actions;
    }
    animate() {
        return new Promise(resolve => {
            document.getElementById('map').insertAdjacentHTML('beforeend', `
            <div id="longest-path-animation" data-player-color="${this.playerColor}" style="color: #${this.playerColor};${this.getCardPosition()}">${this.length}</div>
            `);
            this.setWagonsVisibility(true);
            setTimeout(() => this.endAnimation(resolve), 1900);
        });
    }
    endAnimation(resolve) {
        this.setWagonsVisibility(false);
        const number = document.getElementById('longest-path-animation');
        number.parentElement.removeChild(number);
        resolve(this);
        this.game.endAnimation(this);
        this.actions.end?.();
    }
    getCardPosition() {
        let x = 100;
        let y = 100;
        if (this.routes.length) {
            const map = this.game.getMap();
            const positions = [this.routes[0].from, this.routes[this.routes.length - 1].to].map(cityId => map.cities[cityId]);
            x = (positions[0].x + positions[1].x) / 2;
            y = (positions[0].y + positions[1].y) / 2;
        }
        return `left: ${x}px; top: ${y}px;`;
    }
}

/**
 * Highlights all routes and cities in a player's largest connected network.
 */
class MostConnectedCitiesAnimation extends WagonsAnimation {
    constructor(game, routes, cityIds, length, playerColor, actions) {
        super(game, routes);
        this.length = length;
        this.playerColor = playerColor;
        this.actions = actions;
        this.cities = game.map.getCityElements(cityIds);
    }
    animate() {
        return new Promise(resolve => {
            document.getElementById('map').insertAdjacentHTML('beforeend', `
            <div id="most-connected-cities-animation" data-player-color="${this.playerColor}" style="color: #${this.playerColor};${this.getPosition()}">${this.length}</div>
            `);
            this.cities.forEach(city => city.dataset.highlight = 'true');
            this.setWagonsVisibility(true);
            setTimeout(() => this.endAnimation(resolve), 1900);
        });
    }
    endAnimation(resolve) {
        this.setWagonsVisibility(false);
        this.cities.forEach(city => city.dataset.highlight = 'false');
        document.getElementById('most-connected-cities-animation')?.remove();
        resolve(this);
        this.game.endAnimation(this);
        this.actions.end?.();
    }
    getPosition() {
        if (this.cities.length === 0) {
            return 'left: 100px; top: 100px;';
        }
        const positions = this.cities.map(city => this.game.getMap().cities[Number(city.dataset.cityId)]);
        const x = positions.reduce((sum, city) => sum + city.x, 0) / positions.length;
        const y = positions.reduce((sum, city) => sum + city.y, 0) / positions.length;
        return `left: ${x}px; top: ${y}px;`;
    }
}

/**
 * Longest path animation : wagons used by longest path are highlighted, and length is displayed over the map.
 */
class MandalaRoutesAnimation extends WagonsAnimation {
    constructor(game, routes, cityIds, actions) {
        super(game, routes);
        this.routes = routes;
        this.actions = actions;
        this.cities = [];
        this.cities = game.map.getCityElements(cityIds.filter(cityId => cityId > 0));
    }
    animate() {
        return new Promise(resolve => {
            this.cities.forEach(city => city.dataset.highlight = 'true');
            this.setWagonsVisibility(true);
            setTimeout(() => this.endAnimation(resolve), 1900);
        });
    }
    endAnimation(resolve) {
        this.setWagonsVisibility(false);
        this.cities.forEach(city => city.dataset.highlight = 'false');
        resolve(this);
        this.game.endAnimation(this);
        this.actions.end?.();
    }
    getCardPosition() {
        let x = 100;
        let y = 100;
        if (this.routes.length) {
            const map = this.game.getMap();
            const positions = [this.routes[0].from, this.routes[this.routes.length - 1].to].map(cityId => map.cities[cityId]);
            x = (positions[0].x + positions[1].x) / 2;
            y = (positions[0].y + positions[1].y) / 2;
        }
        return `left: ${x}px; top: ${y}px;`;
    }
}

/**
 * Remaining stations animation : Remaining stations count is displayed over the map.
 */
class RemainingStationsAnimation extends WagonsAnimation {
    constructor(game, remainingStations, playerColor, actions) {
        super(game, []);
        this.remainingStations = remainingStations;
        this.playerColor = playerColor;
        this.actions = actions;
    }
    animate() {
        return new Promise(resolve => {
            dojo.place(`
            <div id="remaining-station-animation">
                ${this.remainingStations}
                <div class="icon station" data-player-color="${this.playerColor}"></div>
            </div>
            `, 'map');
            this.setWagonsVisibility(true);
            setTimeout(() => this.endAnimation(resolve), 1900);
        });
    }
    endAnimation(resolve) {
        this.setWagonsVisibility(false);
        const number = document.getElementById('remaining-station-animation');
        number.parentElement.removeChild(number);
        resolve(this);
        this.game.endAnimation(this);
        this.actions.end?.();
    }
}

/**
 * End score board.
 * It will start empty, and notifications will update it and start animations one by one.
 */
class EndScore {
    constructor(game, players, 
    /** fromReload: if a player refresh when game is over, we skip animations (as there will be no notifications to animate the score board) */
    fromReload, 
    /** bestScore is the top score for the game, so progression shown as train moving forward is relative to best score */
    bestScore) {
        this.game = game;
        this.players = players;
        this.bestScore = bestScore;
        /** Player scores (key is player id) */
        this.scoreCounters = [];
        /** Unrevealed destinations counters (key is player id) */
        this.destinationCounters = [];
        /** Complete destinations counters (key is player id) */
        this.completedDestinationCounters = [];
        /** Uncomplete destinations counters (key is player id) */
        this.uncompletedDestinationCounters = [];
        players.forEach(player => {
            const playerId = Number(player.id);
            document.getElementById('score-table-body').insertAdjacentHTML('beforeend', `<tr id="score${player.id}">
                <td id="score-name-${player.id}" class="player-name" data-player-color="${player.color}" style="color: #${player.color}">${player.name}<div id="bonus-card-icons-${player.id}" class="bonus-card-icons"></div></td>
                <td id="destinations-score-${player.id}" class="destinations">
                    <div class="icons-grid">
                        <div id="destination-counter-${player.id}" class="icon destination-card"></div>
                        <div id="completed-destination-counter-${player.id}" class="icon completed-destination"></div>
                        <div id="uncompleted-destination-counter-${player.id}" class="icon uncompleted-destination"></div>
                    </div>
                </td>
                ${game.getMap().code === 'india' ? `
                    <td id="mandala-count-${player.id}"></td>
                ` : ``}
                ${game.getMap().code === 'japan' ? `
                    <td id="bullet-train-count-${player.id}"></td>
                ` : ``}
                ${game.getMap().code === 'italy' ? `
                    <td id="regions-bonus-${player.id}"></td>
                ` : ``}
                <td id="train-score-${player.id}" class="train">
                    <div id="train-image-${player.id}" class="train-image" data-player-color="${player.color}"></div>
                </td>
                <td id="end-score-${player.id}" class="total"></td>
            </tr>`);
            const destinationCounter = new ebg.counter();
            destinationCounter.create(`destination-counter-${player.id}`);
            destinationCounter.setValue(fromReload ? 0 : this.game.destinationCardCounters[player.id].getValue());
            this.destinationCounters[playerId] = destinationCounter;
            const completedDestinationCounter = new ebg.counter();
            completedDestinationCounter.create(`completed-destination-counter-${player.id}`);
            completedDestinationCounter.setValue(fromReload ? player.completedDestinations.length : 0);
            this.completedDestinationCounters[playerId] = completedDestinationCounter;
            const uncompletedDestinationCounter = new ebg.counter();
            uncompletedDestinationCounter.create(`uncompleted-destination-counter-${player.id}`);
            uncompletedDestinationCounter.setValue(fromReload ? player.uncompletedDestinations.length : 0);
            this.uncompletedDestinationCounters[playerId] = uncompletedDestinationCounter;
            const scoreCounter = new ebg.counter();
            scoreCounter.create(`end-score-${player.id}`);
            scoreCounter.setValue(this.game.getPlayerScore(playerId));
            this.scoreCounters[playerId] = scoreCounter;
            this.moveTrain(playerId);
        });
        // if we are at reload of end state, we display values, else we wait for notifications
        if (fromReload) {
            const longestPath = Math.max(...players.map(player => player.longestPathLength));
            const mostConnectedCities = Math.max(...players.map(player => player.mostConnectedCities));
            this.setBestScore(bestScore);
            const maxCompletedDestinations = players.map(player => player.completedDestinations.length).reduce((a, b) => (a > b) ? a : b, 0);
            players.forEach(player => {
                if (Number(player.score) == bestScore) {
                    this.highlightWinnerScore(player.id);
                }
                if (this.game.isLongestPathBonusActive() && player.longestPathLength == longestPath) {
                    this.setLongestPathWinner(player.id, longestPath);
                }
                if (this.game.isGlobetrotterBonusActive() && player.completedDestinations.length == maxCompletedDestinations) {
                    this.setGlobetrotterWinner(player.id, maxCompletedDestinations);
                }
                if (this.game.getMap().pointsForMostConnectedCities !== null && player.mostConnectedCities == mostConnectedCities) {
                    this.setMostConnectedCitiesWinner(player.id, mostConnectedCities);
                }
                for (const type of player.wonBonusCards ?? []) {
                    this.setBonusCardWinner(player.id, type, false);
                }
                if (player.mandalaCount !== undefined) {
                    this.setMandalaCount(player.id, player.mandalaCount);
                }
                if (player.mapSpecificData.bulletTrainPosition !== undefined) {
                    this.setBulletTrainCount(player.id, player.mapSpecificData.bulletTrainPosition);
                }
                if (player.mapSpecificData.regionsCount !== undefined) {
                    this.setRegionsCount(player.id, player.mapSpecificData.regionsCount);
                }
                this.updateDestinationsTooltip(player);
            });
        }
    }
    /**
     * Add golden highlight to top score player(s)
     */
    highlightWinnerScore(playerId) {
        document.getElementById(`score${playerId}`).classList.add('highlight');
        document.getElementById(`score-name-${playerId}`).style.color = '';
    }
    /**
     * Save best score so we can move trains.
     */
    setBestScore(bestScore) {
        this.bestScore = bestScore;
        this.players.forEach(player => this.moveTrain(Number(player.id)));
    }
    /**
     * Set score, and animate train to new score.
     */
    setPoints(playerId, points) {
        this.scoreCounters[playerId].toValue(points);
        this.moveTrain(playerId);
    }
    /**
     * Move train to represent score progression.
     */
    moveTrain(playerId) {
        const scorePercent = 100 * this.scoreCounters[playerId].getValue() / Math.max(50, this.bestScore);
        document.getElementById(`train-image-${playerId}`).style.right = `${100 - scorePercent}%`;
    }
    /**
     * Show score animation for a revealed destination.
     */
    scoreDestination(playerId, destination, destinationRoutes, stationCityIds, isFastEndScoring = false) {
        const state = destinationRoutes ? 'completed' : 'uncompleted';
        const endFunction = () => {
            (destinationRoutes ? this.completedDestinationCounters : this.uncompletedDestinationCounters)[playerId].incValue(1);
            this.destinationCounters[playerId].incValue(-1);
            if (this.destinationCounters[playerId].getValue() == 0) {
                document.getElementById(`destination-counter-${playerId}`).classList.add('hidden');
            }
        };
        if (isFastEndScoring) {
            endFunction();
            return;
        }
        const newDac = new DestinationCompleteAnimation(this.game, destination, destinationRoutes, `destination-counter-${playerId}`, `${destinationRoutes ? 'completed' : 'uncompleted'}-destination-counter-${playerId}`, {
            change: () => {
                this.game.bga.sounds.play(`${destinationRoutes ? 'completed' : 'uncompleted'}-end`);
                this.game.bga.gameui.disableNextMoveSound();
            },
            end: endFunction,
        }, state, 0.15 / this.game.getZoom(), stationCityIds);
        this.game.addAnimation(newDac);
    }
    updateDestinationsTooltip(player) {
        let html = `<div class="destinations-flex">
            <div>
                ${player.completedDestinations?.map(destination => `<div class="destination-card completed" style="${getBackgroundInlineStyleForDestination(this.game.getMap(), destination)}"></div>`)}
            </div>
            <div>
                ${player.uncompletedDestinations?.map(destination => `<div class="destination-card uncompleted" style="${getBackgroundInlineStyleForDestination(this.game.getMap(), destination)}"></div>`)}
            </div>
        </div>`;
        if (document.getElementById(`destinations-score-${player.id}`)) {
            this.game.setTooltip(`destinations-score-${player.id}`, html);
        }
    }
    /**
     * Show mandala routes animation for a player.
     */
    showMandalaRoutes(routes, cityIds, isFastEndScoring = false) {
        if (isFastEndScoring) {
            return;
        }
        const newDac = new MandalaRoutesAnimation(this.game, routes, cityIds, {
            end: () => {
                //this.game.bga.sounds.play(`longest-line-scoring`);
                //this.game.bga.gameui.disableNextMoveSound();
            }
        });
        this.game.addAnimation(newDac);
    }
    /**
     * Show longest path animation for a player.
     */
    showLongestPath(playerColor, routes, length, isFastEndScoring = false) {
        if (isFastEndScoring) {
            return;
        }
        const newDac = new LongestPathAnimation(this.game, routes, length, playerColor, {
            end: () => {
                this.game.bga.sounds.play(`longest-line-scoring`);
                this.game.bga.gameui.disableNextMoveSound();
            }
        });
        this.game.addAnimation(newDac);
    }
    /** Show the largest connected-city network for a player. */
    showMostConnectedCities(playerColor, routes, cities, length, isFastEndScoring = false) {
        if (isFastEndScoring) {
            return;
        }
        this.game.addAnimation(new MostConnectedCitiesAnimation(this.game, routes, cities, length, playerColor, {}));
    }
    /**
     * Add Globetrotter badge to the Globetrotter winner(s).
     */
    setGlobetrotterWinner(playerId, length) {
        document.getElementById(`bonus-card-icons-${playerId}`).insertAdjacentHTML('beforeend', `<div id="globetrotter-bonus-card-${playerId}" class="globetrotter bonus-card bonus-card-icon"></div>`);
        this.game.setTooltip(`globetrotter-bonus-card-${playerId}`, `
        <div><strong>${_('Most Completed Tickets')} : ${length}</strong></div>
        <div>${this.game.getBonusCardDescription('globetrotter')}</div>
        <div class="globetrotter bonus-card"></div>
        `);
    }
    setBonusCardWinner(playerId, type, animate) {
        const id = `won-bonus-card-${playerId}-${type}`;
        if (!document.getElementById(id)) {
            const zone = document.getElementById(`bonus-card-icons-${playerId}`);
            this.game.map.addNorthernLightsBonusCard(zone, type, { id, animate });
        }
    }
    setMandalaCount(playerId, length) {
        document.getElementById(`mandala-count-${playerId}`).insertAdjacentHTML('afterbegin', `<div class="mandala-count">${length} <div class="mandala-icon"></div></div>`);
    }
    setBulletTrainCount(playerId, position) {
        document.getElementById(`bullet-train-count-${playerId}`).innerHTML = `<div class="bullet-train-count">${position} <div class="bullet-train-icon"></div></div>`;
    }
    setRegionsCount(playerId, regionsCount) {
        document.getElementById(`regions-bonus-${playerId}`).innerHTML = `<div class="regions-bonus">${regionsCount}<span><div class="region-icon"></div></span></div>`;
    }
    /**
     * Show longest path animation for a player.
     */
    showRemainingStations(playerColor, remainingStations, isFastEndScoring = false) {
        if (isFastEndScoring) {
            return;
        }
        const newDac = new RemainingStationsAnimation(this.game, remainingStations, playerColor, {});
        this.game.addAnimation(newDac);
    }
    /**
     * Add longest path badge to the longest path winner(s).
     */
    setLongestPathWinner(playerId, length) {
        document.getElementById(`bonus-card-icons-${playerId}`).insertAdjacentHTML('beforeend', `<div id="longest-path-bonus-card-${playerId}" class="longest-path bonus-card bonus-card-icon"></div>`);
        this.game.setTooltip(`longest-path-bonus-card-${playerId}`, `
        <div><strong>${_('Longest path')} : ${length}</strong></div>
        <div>${this.game.getBonusCardDescription('longest-path')}</div>
        <div class="longest-path bonus-card"></div>
        `);
    }
    setMostConnectedCitiesWinner(playerId, length) {
        document.getElementById(`bonus-card-icons-${playerId}`).insertAdjacentHTML('beforeend', `<div id="most-connected-cities-bonus-card-${playerId}" class="most-connected-cities bonus-card bonus-card-icon"></div>`);
        this.game.setTooltip(`most-connected-cities-bonus-card-${playerId}`, `
        <div><strong>${_('Asian Explorer')} : ${length}</strong></div>
        <div>${this.game.getBonusCardDescription('most-connected-cities')}</div>
        <div class="most-connected-cities bonus-card"></div>
        `);
    }
}

class LegendaryCharacterManager {
    getCardHTML(character, settings) {
        return `
        <div${settings.id ? ` id="${settings.id}"` : ``} class="legendary-character-card" data-character="${character}">${settings.text ?? true ? `
            <div class="timing bga-autofit">${this.getTiming(character)}</div>
            <div class="description bga-autofit bga-autofit__start">${this.getDescription(character)}</div>
        ` : ``}</div>
        `;
    }
    getTooltipHTML(character) {
        return `
        <h3>${this.getCharacterName(character)}</h3>
        <div><strong>${this.getTiming(character)}</strong></div>
        <div>${this.getDescription(character)}</div>
        `;
    }
    getCharacterName(character) {
        switch (character) {
            case 1: return 'Phileas FOGG';
            case 2: return 'Irene ADLER';
            case 3: return 'Mina HARKER';
            case 4: return 'Captain NEMO';
            case 5: return 'Arsène LUPIN';
        }
    }
    getTiming(character) {
        return character === 3 ? _('Once per turn') : _('Once per game');
    }
    getDescription(character) {
        switch (character) {
            case 1: return _('On your turn, you can claim a route that has already been claimed by another player, following normal Claim Routes rules as if the route was available. You must use a set of the required number of train cards of the color of the route. Place your trains next to the train cars already on the route.\nThis counts as your turn.').replace('\n', '<br>');
            case 2: return _('At the end of the game, before calculating the final scores, discard up to 2 incomplete tickets.\nThese tickets do not count against your score.').replace('\n', '<br>');
            case 3: return _('During your turn, when you play train cards, you can play 1 set of 2 train cards of any 1 color to count as a locomotive.').replace('\n', '<br>');
            case 4: return _('On your turn, you can play up to 7 train cards to claim as many routes with them as possible, following normal Claim Routes rules. The routes must form a continuous path. Each train card can only be used for 1 route.\nThis counts as your turn.').replace('\n', '<br>');
            case 5: return _('When you claim a route, you can ignore its color and claim it as if it was a gray route. You still have to claim it using a set of train cards of any 1 color.').replace('\n', '<br>');
        }
    }
}

const CROSSHAIR_SIZE = 20;
/**
 * Player's train car cards.
 */
class PlayerTrainCars {
    constructor(game, player, trainCars) {
        this.game = game;
        this.left = true;
        this.route = null;
        this.city = null;
        this.selectable = false;
        this.selectedColor = null;
        this.playerId = Number(player.id);
        this.addTrainCars(trainCars);
    }
    /**
     * Add train cars to player's hand.
     */
    addTrainCars(trainCars, from) {
        trainCars.forEach(trainCar => {
            const group = this.getGroup(trainCar.type);
            const deg = Math.round(-4 + Math.random() * 8);
            let card = document.getElementById(`train-car-card-${trainCar.id}`);
            const groupTrainCarCards = group.getElementsByClassName('train-car-cards')[0];
            if (!card) {
                let html = `
                <div id="train-car-card-${trainCar.id}" class="train-car-card" data-color="${trainCar.type}"></div>
                `;
                groupTrainCarCards.insertAdjacentHTML('beforeend', html);
                card = document.getElementById(`train-car-card-${trainCar.id}`);
            }
            else {
                groupTrainCarCards.appendChild(card);
            }
            card.dataset.handRotation = `${deg}`;
            const degWithColorBlind = this.left && this.game.isColorBlindMode() ? 180 + deg : deg;
            card.style.transform = `rotate(${degWithColorBlind}deg)`;
            if (from) {
                const card = document.getElementById(`train-car-card-${trainCar.id}`);
                this.addAnimationFrom(card, group, from, deg, degWithColorBlind);
            }
        });
        this.updateCounters();
    }
    /**
     * Set player table position.
     */
    setPosition(left) {
        this.left = left;
        const div = document.getElementById(`player-table-${this.playerId}-train-cars`);
        div.classList.toggle('left', left);
        this.updateCounters(); // to realign
        this.updateColorBlindRotation();
    }
    /**
     * Rotate 180° on train car cards, if they are on the left, and if color-blind option is on.
     */
    updateColorBlindRotation() {
        const cards = Array.from(document.getElementById(`player-table-${this.playerId}-train-cars`).getElementsByClassName('train-car-card'));
        cards.forEach(card => {
            const deg = Number(card.dataset.handRotation);
            const degWithColorBlind = this.left && this.game.isColorBlindMode() ? 180 + deg : deg;
            card.style.transform = `rotate(${degWithColorBlind}deg)`;
        });
    }
    /**
     * Remove train cars from player's hand.
     */
    removeCards(removeCards) {
        removeCards.forEach(card => {
            const div = document.getElementById(`train-car-card-${card.id}`);
            if (div) {
                const groupDiv = div.closest('.train-car-group');
                div.parentElement.removeChild(div);
                if (!groupDiv.getElementsByClassName('train-car-card').length) {
                    groupDiv.parentElement.removeChild(groupDiv);
                }
                this.updateCounters();
            }
        });
    }
    /**
     * Set if train car cards can be dragged.
     */
    setDraggable(draggable) {
        const groups = Array.from(document.getElementsByClassName('train-car-group'));
        groups.forEach(groupDiv => groupDiv.setAttribute('draggable', draggable.toString()));
    }
    /**
     * Set if train car cards can be selected by a click.
     */
    setSelectable(selectable) {
        this.selectable = selectable;
        if (!selectable && this.selectedColor) {
            this.deselectColor(this.selectedColor);
        }
    }
    /**
     * Return a group of cards (cards of the same color).
     * If it doesn't exists, create it.
     */
    getGroup(type) {
        let group = document.getElementById(`train-car-group-${type}`);
        if (!group) {
            document.getElementById(`player-table-${this.playerId}-train-cars`).insertAdjacentHTML(type == 0 ? 'afterbegin' : 'beforeend', `
            <div id="train-car-group-${type}" class="train-car-group" data-type="${type}">
                <div id="train-car-group-${type}-counter" class="train-car-group-counter">0</div>
                <div id="train-car-group-${type}-cards" class="train-car-cards"></div>
            </div>
            `);
            this.updateCounters();
            group = document.getElementById(`train-car-group-${type}`);
            group.addEventListener('dragstart', (e) => {
                this.deselectColor(this.selectedColor);
                const dt = e.dataTransfer;
                dt.effectAllowed = 'move';
                dt.setData('text/plain', '' + type);
                const mapDiv = document.getElementById('map');
                mapDiv.dataset.dragColor = '' + type;
                // we generate a clone of group (without positionning with transform on the group)
                const groupClone = document.createElement('div');
                groupClone.classList.add('train-car-group', 'drag');
                groupClone.innerHTML = group.innerHTML;
                document.body.appendChild(groupClone);
                groupClone.offsetHeight;
                dt.setDragImage(groupClone, -CROSSHAIR_SIZE, -CROSSHAIR_SIZE);
                setTimeout(() => document.body.removeChild(groupClone));
                setTimeout(() => {
                    group.classList.add('hide');
                }, 0);
                this.game.map.addDragOverlay();
                return true;
            });
            group.addEventListener('dragend', (e) => {
                setTimeout(() => group.classList.remove('hide'), 50);
                const mapDiv = document.getElementById('map');
                mapDiv.dataset.dragColor = '';
                this.game.map.removeDragOverlay();
            });
            group.addEventListener('click', () => {
                if (this.route) {
                    this.game.chooseActionState.clickedRouteColorChosen(this.route, type);
                }
                else if (this.city) {
                    this.game.chooseActionState.clickedCityColorChosen(this.city, type);
                }
                else if (this.selectable) {
                    if (this.selectedColor === type) {
                        this.deselectColor(type);
                    }
                    else if (this.selectedColor !== null) {
                        this.deselectColor(this.selectedColor);
                        this.selectColor(type);
                    }
                    else {
                        this.selectColor(type);
                    }
                }
            });
        }
        return group;
    }
    getSelectedColor() {
        return this.selectedColor;
    }
    selectColor(color) {
        const group = document.getElementById(`train-car-group-${color}`);
        group?.classList.add('selected');
        this.selectedColor = color;
        this.game.selectedColorChanged(this.selectedColor);
    }
    deselectColor(color) {
        if (color === null) {
            return;
        }
        const group = document.getElementById(`train-car-group-${color}`);
        group?.classList.remove('selected');
        this.selectedColor = null;
        this.game.selectedColorChanged(this.selectedColor);
    }
    getGroups() {
        return Array.from(document.getElementsByClassName('train-car-group'));
    }
    /**
     * Update counters on color groups.
     */
    updateCounters() {
        const groups = this.getGroups();
        const middleIndex = (groups.length - 1) / 2;
        groups.forEach((groupDiv, index) => {
            const distanceFromIndex = index - middleIndex;
            const count = groupDiv.getElementsByClassName('train-car-card').length;
            groupDiv.dataset.count = '' + count;
            groupDiv.getElementsByClassName('train-car-group-counter')[0].innerHTML = `${count > 1 ? count : ''}`;
            const angle = distanceFromIndex * 4;
            groupDiv.dataset.angle = '' + angle;
            groupDiv.style.transform = `translate${this.left ? 'X(-' : 'Y('}${Math.pow(Math.abs(distanceFromIndex) * 2, 2)}px) rotate(${angle}deg)`;
            groupDiv.parentNode.appendChild(groupDiv);
        });
    }
    /**
     * Add an animation to the card (when it is created).
     */
    addAnimationFrom(card, group, from, deg, degWithColorBlind) {
        if (!this.game.bga.gameui.bgaAnimationsActive()) {
            return;
        }
        const trainCars = document.getElementById(`player-table-${this.playerId}-train-cars`);
        trainCars.classList.add('new-card-animation');
        const destinationBR = card.getBoundingClientRect();
        const originBR = from.getBoundingClientRect();
        const deltaX = destinationBR.left - originBR.left;
        const deltaY = destinationBR.top - originBR.top;
        card.style.zIndex = '10';
        card.style.transition = `transform 0.5s linear`;
        const zoom = this.game.getZoom();
        const angle = -Number(group.dataset.angle);
        card.style.transform = `rotate(${this.left ? angle : angle - 90}deg) translate(${-deltaX / zoom}px, ${-deltaY / zoom}px)`;
        setTimeout(() => {
            card.style.transform = `rotate(${deg}deg)`;
            if (degWithColorBlind != deg) {
                setTimeout(() => card.style.transform = `rotate(${degWithColorBlind}deg)`, 500);
            }
        }, 0);
        setTimeout(() => {
            card.style.zIndex = null;
            card.style.transition = null;
            trainCars.classList.remove('new-card-animation');
        }, 500);
    }
    /**
     * Get the colors a player can use to claim a given route.
     */
    setSelectableTrainCarColors(route, possibleColors) {
        this.route = route;
        const groups = this.getGroups();
        groups.forEach(groupDiv => {
            if (route) {
                const color = Number(groupDiv.dataset.type);
                groupDiv.classList.toggle('disabled', color != 0 && !possibleColors.includes(color));
            }
            else {
                groupDiv.classList.remove('disabled');
            }
        });
    }
    /**
     * Get the colors a player can use to claim a given city.
     */
    setSelectableTrainCarColorsForStation(city, possibleColors) {
        this.city = city;
        const groups = this.getGroups();
        groups.forEach(groupDiv => {
            if (city) {
                const color = Number(groupDiv.dataset.type);
                groupDiv.classList.toggle('disabled', !possibleColors.includes(color));
            }
            else {
                groupDiv.classList.remove('disabled');
            }
        });
    }
}

const DRAG_AUTO_ZOOM_DELAY = 2000;
const SIDES = ['left', 'right', 'top', 'bottom'];
const CORNERS = ['bottom-left', 'bottom-right', 'top-left', 'top-right'];
const DECK_WIDTH = 250;
const PLAYER_WIDTH = 305;
const PLAYER_HEIGHT = 257; // avg height (4 destination cards)
// Japan's inset cities, keyed by the city also shown on the main map.
const JAPAN_INSET_CITY_IDS = {
    17: [6, 13, 17, 18, 24, 28, 33], // Kyushu (Kokura)
    43: [3, 5, 10, 15, 25, 37, 39, 40, 43, 46, 48], // Tokyo
};
/**
 * Manager for in-map zoom.
 */
class InMapZoomManager {
    constructor(map) {
        this.pos = { dragging: false, top: 0, left: 0, x: 0, y: 0 }; // for map drag (if zoomed)
        this.zoomed = false; // indicates if in-map zoom is active
        this.mapZoomDiv = document.getElementById('map-zoom');
        this.mapDiv = document.getElementById('map');
        // Attach the handler
        this.mapDiv.addEventListener('mousedown', e => this.mouseDownHandler(e));
        document.addEventListener('mousemove', e => this.mouseMoveHandler(e));
        document.addEventListener('mouseup', e => this.mouseUpHandler());
        document.getElementById('zoom-button').addEventListener('click', () => this.toggleZoom());
        this.mapDiv.addEventListener('dragover', e => {
            if (e.offsetX !== this.dragClientX || e.offsetY !== this.dragClientY) {
                this.dragClientX = e.offsetX;
                this.dragClientY = e.offsetY;
                this.dragOverMouseMoved(e.offsetX, e.offsetY);
            }
        });
        this.mapDiv.addEventListener('dragleave', e => {
            clearTimeout(this.autoZoomTimeout);
            this.autoZoomTimeout = null;
        });
        this.mapDiv.addEventListener('drop', e => {
            clearTimeout(this.autoZoomTimeout);
            this.autoZoomTimeout = null;
        });
    }
    dragOverMouseMoved(clientX, clientY) {
        if (this.autoZoomTimeout) {
            clearTimeout(this.autoZoomTimeout);
        }
        this.autoZoomTimeout = setTimeout(() => {
            if (!this.hoveredRoute) { // do not automatically change the zoom when player is dragging over a route!
                this.toggleZoom(clientX / this.mapDiv.clientWidth, clientY / this.mapDiv.clientHeight);
            }
            this.autoZoomTimeout = null;
        }, DRAG_AUTO_ZOOM_DELAY);
    }
    /**
     * Handle click on zoom button. Toggle between full map and in-map zoom.
     */
    toggleZoom(scrollRatioX = null, scrollRatioY = null) {
        this.zoomed = !this.zoomed;
        this.mapDiv.style.transform = this.zoomed ? `scale(1.8)` : '';
        dojo.toggleClass('zoom-button', 'zoomed', this.zoomed);
        dojo.toggleClass('map-zoom', 'scrollable', this.zoomed);
        this.mapDiv.style.cursor = this.zoomed ? 'grab' : 'default';
        if (this.zoomed) {
            if (scrollRatioX && scrollRatioY) {
                this.mapZoomDiv.scrollLeft = (this.mapZoomDiv.scrollWidth - this.mapZoomDiv.clientWidth) * scrollRatioX;
                this.mapZoomDiv.scrollTop = (this.mapZoomDiv.scrollHeight - this.mapZoomDiv.clientHeight) * scrollRatioY;
            }
        }
        else {
            this.mapZoomDiv.scrollTop = 0;
            this.mapZoomDiv.scrollLeft = 0;
        }
    }
    /**
     * Handle mouse down, to grap map and scroll in it (imitate mobile touch scroll).
     */
    mouseDownHandler(e) {
        if (!this.zoomed) {
            return;
        }
        this.mapDiv.style.cursor = 'grabbing';
        this.pos = {
            dragging: true,
            left: this.mapDiv.scrollLeft,
            top: this.mapDiv.scrollTop,
            // Get the current mouse position
            x: e.clientX,
            y: e.clientY,
        };
    }
    /**
     * Handle mouse move, to grap map and scroll in it (imitate mobile touch scroll).
     */
    mouseMoveHandler(e) {
        if (!this.zoomed || !this.pos.dragging) {
            return;
        }
        // How far the mouse has been moved
        const dx = e.clientX - this.pos.x;
        const dy = e.clientY - this.pos.y;
        const factor = 0.1;
        // Scroll the element
        this.mapZoomDiv.scrollTop -= dy * factor;
        this.mapZoomDiv.scrollLeft -= dx * factor;
    }
    /**
     * Handle mouse up, to grap map and scroll in it (imitate mobile touch scroll).
     */
    mouseUpHandler() {
        if (!this.zoomed || !this.pos.dragging) {
            return;
        }
        this.mapDiv.style.cursor = 'grab';
        this.pos.dragging = false;
    }
    setHoveredRoute(route) {
        this.hoveredRoute = route;
    }
    setHoveredCity(city) {
        this.hoveredCity = city;
    }
}
/**
 * Map creation and in-map zoom handler.
 */
class TtrMap {
    /**
     * Place map corner illustration and borders, cities, routes, and bind events.
     */
    constructor(game, map, players, claimedRoutes, builtStations, illustration, mapSpecificData) {
        this.game = game;
        this.map = map;
        this.players = players;
        this.mapSpecificData = mapSpecificData;
        this.dragOverlay = null;
        this.crosshairTarget = null;
        this.crosshairHalfSize = 0;
        this.crosshairShift = 0;
        this.claimedRoutesIds = [];
        this.routeClaimCounts = new Map();
        this.claimedCitiesIds = [];
        this.activeDestinationCityElements = new Set();
        this.highlightedDestinationCityElements = new Set();
        this.toConnectCityElements = new Set();
        this.selectableDestinationCityElementsByDestination = new Map();
        this.selectedDestinationCityElementsByDestination = new Map();
        // map specific
        this.mountainCarCounters = [];
        this.remainingBulletTrainCarCounters = null;
        this.UK_TECHNOLOGIES = null;
        this.UK_TECHNOLOGIES = [
            [_('Wales Concession'), _('Claim routes into any city in Wales.')],
            [_('Ireland / France Concession'), _('Claim routes into any city in Ireland or France.')],
            [_('Scotland Concession'), _('Claim routes into any city in Scotland.')],
            [_('Mechanical Stoker'), _('Claim 3-space routes.')],
            [_('Superheated Steam Boiler'), _('Claim 4-, 5-, and 6-space routes. Mechanical Stoker is still needed for 3-space routes.')],
            [_('Propellers'), _('Claim Ferry routes.')],
            [_('Booster'), _('Use any 3 Train Car cards as a Locomotive instead of 4.')],
            [_('Boiler Lagging'), _('Score 1 extra point for every route you claim.')],
            [_('Steam Turbines'), _('Score 2 extra points for every Ferry route you claim, or 3 with Boiler Lagging.')],
            [_('Double Heading'), _('At game end, score 2 points for each completed Destination Ticket.')],
            [_('Right of Way'), _('Immediately claim a route already claimed by another player. Pay its usual cost, place your trains beside theirs, then return this card to the table.')],
            [_('Thermocompressor'), _('Claim 2 routes this turn, then return this card to the table.')],
            [_('Water Tenders'), _('When drawing Train Car cards, you may draw 3 blind cards instead of the usual 2.')],
            [_('Risky Contracts'), _('At game end, score 20 points if you have the most completed Destination Tickets; otherwise lose 20. Available only before the first Train Car deck reshuffle.')],
            [_('Equalising Beam'), _('At game end, score 15 points if you have the longest continuous route; otherwise lose 15. Available only before the first Train Car deck reshuffle.')],
            [_('Diesel Power'), _('When claiming a route, play 1 fewer card than required. You must still play at least 1 card and cannot ignore a Locomotive on a Ferry route.')],
        ];
        this.mapDiv = document.getElementById('map');
        // map border
        this.mapDiv.insertAdjacentHTML('afterbegin', `
            <div class="illustration" data-illustration="${illustration}"></div>
            <div id="cities"></div>
            <div id="track-pieces"></div>
            <div id="route-spaces"></div>
            <div id="train-cars"></div>
            <div id="stations"></div>
            <div id="city-markers"></div>
        `);
        SIDES.forEach(side => document.getElementById('map-and-borders').insertAdjacentHTML('beforeend', `<div class="side ${side}"></div>`));
        CORNERS.forEach(corner => document.getElementById('map-and-borders').insertAdjacentHTML('beforeend', `<div class="corner ${corner}"></div>`));
        map.bigCities.forEach(bigCity => document.getElementById('cities').insertAdjacentHTML('beforeend', `<div class="big-city" style="left: ${bigCity.x}px; top: ${bigCity.y}px; width: ${bigCity.width}px;"></div>`));
        this.createRouteSpaces('route-spaces');
        Object.entries(mapSpecificData.placedTrackPieces ?? {}).forEach(([routeId, color]) => this.placeTrackPiece(Number(routeId), color));
        this.createCities(map.stations !== null);
        this.setClaimedRoutes(claimedRoutes, null);
        this.setBuiltStations(builtStations, null);
        this.setAlvin(mapSpecificData.alvin);
        this.resizedDiv = document.getElementById('resized');
        this.inMapZoomManager = new InMapZoomManager(map);
        document.getElementById('map-destination-highlight-shadow').addEventListener('click', () => this.game.setHighligthedDestination(null));
        this.game.setTooltipToClass(`train-car-deck-hidden-pile-tooltip`, `<strong>${_('Train cars deck')}</strong><br><br>
        ${_('Click here to pick one or two hidden train car cards')}`);
        this.game.setTooltip(`destination-deck-hidden-pile`, `<strong>${_('Destinations deck')}</strong><br><br>
        ${_('Click here to take three new destination cards (keep at least one)')}`);
        this.setMapSpecificData();
    }
    createRouteSpaces(destination, shiftX = 0, shiftY = 0) {
        Object.values(this.map.routes).filter(route => !this.claimedRoutesIds.includes(route.id)).forEach(route => route.spaces.forEach((space, spaceIndex) => {
            let title = `${dojo.string.substitute(_('${from} to ${to}'), {
                from: this.game.getCityName(route.from),
                to: this.game.getCityName(route.to),
            })}, ${route.spaces.length} ${getColor(route.color, 'route')}`;
            if (route.tunnel) {
                title += ` (${_("Tunnel")})`;
            }
            if (route.locomotives) {
                title += ` (${_("${number} locomotive(s) required").replace('${number}', `${route.locomotives}`)})`;
            }
            if (route.mountain) {
                title += ` (${_("${number} mountain X").replace('${number}', `${route.mountain}`)})`;
            }
            document.getElementById(destination).insertAdjacentHTML('beforeend', `<div id="${destination}-route${route.id}-space${spaceIndex}" class="route-space ${route.tunnel ? 'tunnel' : ''}" 
                    style="transform: translate(${space.x + shiftX}px, ${space.y + shiftY}px) rotate(${space.angle}deg);"
                    title="${title}"
                    data-route="${route.id}" data-color="${route.color}"
                ></div>`);
            const spaceDiv = document.getElementById(`${destination}-route${route.id}-space${spaceIndex}`);
            if (destination == 'route-spaces') {
                this.setSpaceClickEvents(spaceDiv, route);
            }
            else {
                this.setSpaceDragEvents(spaceDiv, route);
            }
        }));
    }
    createCities(withEvents) {
        Object.entries(this.map.cities).forEach(entry => {
            const city = entry[1];
            city.id = Number(entry[0]);
            const coordinates = [
                [city.x, city.y],
            ];
            if (city.extraCoordinates) {
                coordinates.push(city.extraCoordinates);
            }
            coordinates.forEach(coordinate => {
                const x = coordinate[0];
                const y = coordinate[1];
                document.getElementById('cities').insertAdjacentHTML('beforeend', `<div class="city" data-city-id="${city.id}"
                    style="transform: translate(${x}px, ${y}px);"
                    title="${this.game.getCityName(city.id)}"
                ></div>`);
            });
            if (!this.claimedCitiesIds.some(id => id == city.id)) {
                this.getCityElements([city.id]).forEach(cityDiv => this.setCityClickEvents(cityDiv, city));
            }
        });
    }
    /**
     * Handle dragging train car cards over a route.
     */
    routeDragOver(e, route) {
        const cardsColor = Number(this.mapDiv.dataset.dragColor);
        let overRoute = route;
        if (cardsColor > 0 && route.color > 0 && cardsColor != route.color) {
            const otherRoute = this.game.getOtherDoubleRoutes(route).find(otherRoute => otherRoute.color == cardsColor && this.game.chooseActionState.canClaimRoute(otherRoute, cardsColor));
            if (otherRoute && otherRoute.color == cardsColor) {
                overRoute = otherRoute;
            }
        }
        let canClaimRoute = this.game.chooseActionState.canClaimRoute(overRoute, cardsColor);
        this.setHoveredRoute(overRoute, canClaimRoute);
        if (canClaimRoute) {
            e.preventDefault();
        }
    }
    ;
    /**
     * Handle dragging train car cards over a city.
     */
    cityDragOver(e, city) {
        const cardsColor = Number(this.mapDiv.dataset.dragColor);
        let canClaimCity = this.game.chooseActionState.canClaimCity(city, cardsColor);
        this.setHoveredCity(city, canClaimCity);
        if (canClaimCity) {
            e.preventDefault();
        }
    }
    ;
    /**
     * Handle dropping train car cards over a route.
     */
    routeDragDrop(e, route) {
        e.preventDefault();
        const mapDiv = document.getElementById('map');
        if (mapDiv.dataset.dragColor == '') {
            return;
        }
        this.setHoveredRoute(null);
        const cardsColor = Number(this.mapDiv.dataset.dragColor);
        mapDiv.dataset.dragColor = '';
        let overRoute = route;
        if (cardsColor > 0 && route.color > 0 && cardsColor != route.color) {
            const otherRoute = this.game.getOtherDoubleRoutes(route).find(otherRoute => otherRoute.color == cardsColor && this.game.chooseActionState.canClaimRoute(otherRoute, cardsColor));
            if (otherRoute && otherRoute.color == cardsColor) {
                overRoute = otherRoute;
            }
        }
        this.game.chooseActionState.clickedRouteColorChosen(overRoute, cardsColor);
    }
    ;
    /**
     * Handle dropping train car cards over a city.
     */
    cityDragDrop(e, city) {
        e.preventDefault();
        const mapDiv = document.getElementById('map');
        if (mapDiv.dataset.dragColor == '') {
            return;
        }
        this.setHoveredCity(null);
        const cardsColor = Number(this.mapDiv.dataset.dragColor);
        mapDiv.dataset.dragColor = '';
        this.game.chooseActionState.clickedCityColorChosen(city, cardsColor);
    }
    /**
     * Bind click events to route space.
     */
    setSpaceClickEvents(spaceDiv, route) {
        spaceDiv.addEventListener('dragenter', e => this.routeDragOver(e, route));
        spaceDiv.addEventListener('dragover', e => this.routeDragOver(e, route));
        spaceDiv.addEventListener('dragleave', e => this.setHoveredRoute(null));
        spaceDiv.addEventListener('drop', e => this.routeDragDrop(e, route));
        spaceDiv.addEventListener('click', () => {
            if (this.game.gamedatas.gamestate.name === 'PlaceTrackPiece') {
                this.game.placeTrackPieceState.clickedRoute(route);
            }
            else {
                this.game.chooseActionState.clickedRoute(route);
            }
        });
    }
    /**
     * Bind drag events to route space.
     */
    setSpaceDragEvents(spaceDiv, route) {
        spaceDiv.addEventListener('dragenter', e => this.routeDragOver(e, route));
        spaceDiv.addEventListener('dragover', e => this.routeDragOver(e, route));
        spaceDiv.addEventListener('dragleave', e => this.setHoveredRoute(null));
        spaceDiv.addEventListener('drop', e => this.routeDragDrop(e, route));
    }
    /**
     * Bind click events to vity.
     */
    setCityClickEvents(spaceDiv, city) {
        spaceDiv.addEventListener('click', () => this.game.chooseActionState.clickedCity(city));
    }
    /**
     * Bind drag events to city.
     */
    setCityDragEvents(cityDiv, city) {
        cityDiv.addEventListener('dragenter', e => this.cityDragOver(e, city));
        cityDiv.addEventListener('dragover', e => this.cityDragOver(e, city));
        cityDiv.addEventListener('dragleave', e => this.setHoveredCity(null));
        cityDiv.addEventListener('drop', e => this.cityDragDrop(e, city));
    }
    /**
     * Highlight selectable route spaces.
     */
    placeTrackPiece(routeId, color) {
        const route = this.map.routes[routeId];
        route.color = color;
        document.getElementById(`track-piece-${routeId}`)?.remove();
        const first = route.spaces[0];
        const last = route.spaces[route.spaces.length - 1];
        const angle = route.spaces.length === 1 ? first.angle : Math.atan2(last.y - first.y, last.x - first.x) * 180 / Math.PI;
        document.getElementById('track-pieces').insertAdjacentHTML('beforeend', `
            <div id="track-piece-${routeId}" class="track-piece" data-length="${route.spaces.length}" data-color="${color}"
                style="--track-piece-x: ${(first.x + last.x) / 2}px; --track-piece-y: ${(first.y + last.y) / 2}px; --track-piece-angle: ${angle}deg;"></div>
        `);
        document.querySelectorAll(`.route-space[data-route="${routeId}"]`).forEach(space => {
            space.dataset.color = String(color);
            space.title = `${this.game.getCityName(route.from)} - ${this.game.getCityName(route.to)}, ${route.spaces.length} ${getColor(color, 'route')}`;
        });
    }
    removeTrackPiece(routeId) {
        document.getElementById(`track-piece-${routeId}`)?.remove();
        this.map.routes[routeId].color = -1;
        document.querySelectorAll(`.route-space[data-route="${routeId}"]`).forEach(space => {
            space.dataset.color = '-1';
        });
    }
    setSelectableRoutes(selectable, possibleRoutes) {
        dojo.query('.route-space').removeClass('selectable');
        if (selectable) {
            possibleRoutes.forEach(route => this.map.routes[route.id].spaces.forEach((_, index) => document.getElementById(`route-spaces-route${route.id}-space${index}`)?.classList.add('selectable')));
        }
    }
    /**
     * Highlight selectable cities.
     */
    setSelectableStations(selectable, possibleStationIds) {
        dojo.query('.city').removeClass('selectable');
        if (selectable) {
            this.getCityElements(possibleStationIds ?? []).forEach(city => city.classList.add('selectable'));
        }
    }
    getCityElements(cityIds) {
        return cityIds.flatMap(cityId => Array.from(this.mapDiv.querySelectorAll(`.city[data-city-id="${cityId}"]`)));
    }
    /**
     * Place train cars on claimed routes.
     * fromPlayerId is for animation (null for no animation)
     */
    setClaimedRoutes(claimedRoutes, fromPlayerId, shifted = false) {
        claimedRoutes.forEach(claimedRoute => {
            const previousClaims = this.routeClaimCounts.get(claimedRoute.routeId) ?? 0;
            this.routeClaimCounts.set(claimedRoute.routeId, previousClaims + 1);
            this.claimedRoutesIds.push(claimedRoute.routeId);
            const route = this.map.routes[claimedRoute.routeId];
            const player = this.players.find(player => Number(player.id) == claimedRoute.playerId);
            const legacyShifted = player && player.legendaryCharacter === 1 && player.legendaryCharacterState === `used:${claimedRoute.routeId}`;
            const shiftIndex = claimedRoute.shiftIndex || ((shifted || legacyShifted) ? Math.max(1, previousClaims) : 0);
            this.setWagons(route, claimedRoute.playerId, fromPlayerId, false, shiftIndex);
            const otherRoutes = this.game.getOtherDoubleRoutes(route);
            const claimedTracks = [route, ...otherRoutes].filter(track => (this.routeClaimCounts.get(track.id) ?? 0) > 0).length;
            if ((otherRoutes.length > 1 && claimedTracks >= this.game.getMaximumTripleRoutes()) || (otherRoutes.length === 1 && claimedTracks >= this.game.getMaximumDoubleRoutes())) {
                otherRoutes.filter(otherRoute => !this.routeClaimCounts.has(otherRoute.id)).forEach(otherRoute => {
                    this.claimedRoutesIds.push(otherRoute.id);
                    otherRoute.spaces.forEach((space, spaceIndex) => {
                        const spaceDiv = document.getElementById(`route-spaces-route${otherRoute.id}-space${spaceIndex}`);
                        if (spaceDiv) {
                            spaceDiv.classList.add('forbidden');
                            this.game.setTooltip(spaceDiv.id, `<strong><span style="color: darkred">${_('Important Note:')}</span> 
                            ${otherRoutes.length > 1 ?
                                (_('With ${players} players, at most ${maximum} tracks of a Triple-Route can be used.')
                                    .replace('${players}', String(this.players.length))
                                    .replace('${maximum}', String(this.game.getMaximumTripleRoutes()))) :
                                (_('With ${players} players, at most ${maximum} tracks of a Double-Route can be used.')
                                    .replace('${players}', String(this.players.length))
                                    .replace('${maximum}', String(this.game.getMaximumDoubleRoutes())))}</strong>`);
                        }
                    });
                });
            }
        });
    }
    animateWagonFromCounter(playerId, wagonId, toX, toY) {
        const wagon = document.getElementById(wagonId);
        const wagonBR = wagon.getBoundingClientRect();
        const fromBR = document.getElementById(`train-car-counter-${playerId}-wrapper`).getBoundingClientRect();
        const zoom = this.game.getZoom();
        const fromX = (fromBR.x - wagonBR.x) / zoom;
        const fromY = (fromBR.y - wagonBR.y) / zoom;
        wagon.style.transform = `translate(${fromX + toX}px, ${fromY + toY}px)`;
        setTimeout(() => {
            wagon.style.transition = 'transform 0.5s';
            wagon.style.transform = `translate(${toX}px, ${toY}px)`;
        }, 0);
    }
    /**
     * Place stations claimed city.
     * fromPlayerId is for animation (null for no animation)
     */
    setBuiltStations(builtStations, fromPlayerId) {
        builtStations?.forEach(builtStation => {
            this.claimedCitiesIds.push(builtStation.cityId);
            const city = this.map.cities[builtStation.cityId];
            const player = this.players.find(player => Number(player.id) == builtStation.playerId);
            this.setStation(city, player, fromPlayerId, false);
        });
    }
    setPlacedCityMarkers(markers) {
        markers.forEach(marker => {
            const id = `city-marker-${marker.cityId}`;
            if (document.getElementById(id)) {
                return;
            }
            const city = this.map.cities[marker.cityId];
            const player = this.players.find(player => Number(player.id) === marker.playerId);
            document.getElementById('city-markers').insertAdjacentHTML('beforeend', `
                <div id="${id}" class="city-marker" data-player-color="${player.color}"
                    data-color-blind-player-no="${player.playerNo}"
                    style="transform: translate(${city.x}px, ${city.y}px)"></div>
            `);
            this.game.setTooltip(id, `${this.game.getCityName(marker.cityId)} — ${player.name}`);
            this.getCityElements([marker.cityId]).forEach(element => element.classList.remove('selectable'));
        });
    }
    setAlvin(alvin) {
        let element = document.getElementById('alvin');
        if (!alvin) {
            element?.remove();
            return;
        }
        if (!element) {
            this.mapDiv.insertAdjacentHTML('beforeend', '<div id="alvin"><span aria-hidden="true">👽</span> Alvin</div>');
            element = document.getElementById('alvin');
        }
        const city = this.map.cities[alvin.cityId];
        const player = this.players.find(player => Number(player.id) === alvin.playerId);
        element.style.transform = `translate(${city.x}px, ${city.y}px)`;
        element.dataset.playerColor = player?.color ?? '';
        this.game.setTooltip('alvin', _('Alvin the Alien') + ` — ${this.game.getCityName(alvin.cityId)}`
            + (player ? ` — ${player.name}` : '')
            + '<br>' + _('Capture Alvin by claiming a route into his city: gain 10 points and move him to a city you control. His controller receives 10 more points at game end.'));
    }
    animateStationFromCounter(playerId, stationId, toX, toY) {
        const station = document.getElementById(stationId);
        const stationBR = station.getBoundingClientRect();
        const fromBR = document.getElementById(`station-counter-${playerId}-wrapper`).getBoundingClientRect();
        const zoom = this.game.getZoom();
        const fromX = (fromBR.x - stationBR.x) / zoom;
        const fromY = (fromBR.y - stationBR.y) / zoom;
        station.style.transform = `translate(${fromX + toX}px, ${fromY + toY}px)`;
        setTimeout(() => {
            station.style.transition = 'transform 0.5s';
            station.style.transform = `translate(${toX}px, ${toY}px)`;
        }, 0);
    }
    /**
     * Place train car on a route space.
     * fromPlayerId is for animation (null for no animation)
     * Phantom is for dragging over a route : wagons are showns translucent.
     */
    setWagon(route, space, spaceIndex, playerId, fromPlayerId, phantom, isLowestFromDoubleHorizontalRoute, shift = undefined, shiftIndex = 0) {
        const player = playerId > 0 ? this.game.bga.players.getPlayerById(playerId) : null;
        const id = `wagon-route${route.id}-space${spaceIndex}${shiftIndex ? `-shifted${shiftIndex}` : ''}${phantom ? '-phantom' : ''}`;
        if (playerId === -1 && spaceIndex !== route.bulletTrainSpaceIndex) {
            return;
        }
        if (document.getElementById(id)) {
            return;
        }
        let angle = -space.angle;
        while (angle < 0) {
            angle += 180;
        }
        while (angle >= 180) {
            angle -= 180;
        }
        let x = space.x;
        let y = space.y;
        const EASE_WEIGHT = 0.75;
        const angleOnOne = (Math.acos(-2 * angle / 180 + 1) / Math.PI) * EASE_WEIGHT + (angle / 180 * (1 - EASE_WEIGHT));
        const angleClassNumber = Math.round(angleOnOne * 36);
        const alreadyPlacedWagons = Array.from(document.querySelectorAll('.wagon'));
        if (isLowestFromDoubleHorizontalRoute) { // we shift a little the train car to let the other route visible
            x += 10 * Math.abs(Math.sin(angle * Math.PI / 180));
            y += 10 * Math.abs(Math.cos(angle * Math.PI / 180));
        }
        if (shift) {
            x += shift.x;
            y += shift.y;
        }
        const xy = x + y;
        const wagonHtml = `<div id="${id}" class="wagon angle${angleClassNumber} ${phantom ? 'phantom' : ''} ${space.top ? 'top' : ''}" data-player-color="${player?.color ?? -1}" data-color-blind-player-no="${player?.playerNo ?? 0}" data-xy="${xy}" style="transform: translate(${x}px, ${y}px)"></div>`;
        // we consider a wagon must be more visible than another if its X + Y is > as the other
        if (!alreadyPlacedWagons.length) {
            document.getElementById('train-cars').insertAdjacentHTML('beforeend', wagonHtml);
        }
        else {
            let placed = false;
            for (let i = 0; i < alreadyPlacedWagons.length; i++) {
                if (Number(alreadyPlacedWagons[i].dataset.xy) > xy) {
                    document.getElementById(alreadyPlacedWagons[i].id).insertAdjacentHTML('beforebegin', wagonHtml);
                    placed = true;
                    break;
                }
            }
            if (!placed) {
                document.getElementById('train-cars').insertAdjacentHTML('beforeend', wagonHtml);
            }
        }
        if (fromPlayerId) {
            this.animateWagonFromCounter(fromPlayerId, id, x, y);
        }
    }
    getShift(route, shiftIndex) {
        const from = this.map.cities[route.from];
        const to = this.map.cities[route.to];
        const shift = 20 * shiftIndex;
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const length = Math.hypot(dx, dy);
        const x = (-dy / length) * shift;
        const y = (dx / length) * shift;
        return { x, y };
    }
    /**
     * Place train cars on a route.
     * fromPlayerId is for animation (null for no animation)
     * Phantom is for dragging over a route : wagons are showns translucent.
     */
    setWagons(route, playerId, fromPlayerId, phantom, shiftIndex = 0) {
        const shift = shiftIndex ? this.getShift(route, shiftIndex) : undefined;
        const isLowestFromDoubleHorizontalRoute = this.isLowestFromDoubleHorizontalRoute(route);
        if (fromPlayerId) {
            route.spaces.forEach((space, spaceIndex) => {
                setTimeout(() => {
                    this.setWagon(route, space, spaceIndex, playerId, fromPlayerId, phantom, isLowestFromDoubleHorizontalRoute, shift, shiftIndex);
                    this.game.bga.sounds.play(`placed-train-car`);
                }, 200 * spaceIndex);
            });
            this.game.bga.gameui.disableNextMoveSound();
        }
        else {
            route.spaces.forEach((space, spaceIndex) => this.setWagon(route, space, spaceIndex, playerId, fromPlayerId, phantom, isLowestFromDoubleHorizontalRoute, shift, shiftIndex));
        }
    }
    /**
     * Place station on a city.
     * Phantom is for dragging over a route : station is shown translucent.
     */
    setStation(city, player, fromPlayerId, phantom) {
        const id = `station${city.id}${phantom ? '-phantom' : ''}`;
        if (document.getElementById(id)) {
            return;
        }
        let x = city.x;
        let y = city.y;
        const stationHtml = `<div id="${id}" class="station ${phantom ? 'phantom' : ''}" data-player-color="${player.color}" data-color-blind-player-no="${player.playerNo}" style="transform: translate(${x}px, ${y}px)"></div>`;
        dojo.place(stationHtml, 'stations');
        if (fromPlayerId) {
            this.animateStationFromCounter(fromPlayerId, id, x, y);
        }
    }
    /**
     * Check if the route is mostly horizontal, and the lowest from a double route
     */
    isLowestFromDoubleHorizontalRoute(route) {
        const otherRoutes = this.game.getOtherDoubleRoutes(route);
        if (!otherRoutes.length) { // not a double route
            return false;
        }
        const routeAvgX = route.spaces.map(space => space.x).reduce((a, b) => a + b, 0);
        const routeAvgY = route.spaces.map(space => space.y).reduce((a, b) => a + b, 0);
        return otherRoutes.every(otherRoute => {
            const otherRouteAvgX = otherRoute.spaces.map(space => space.x).reduce((a, b) => a + b, 0);
            const otherRouteAvgY = otherRoute.spaces.map(space => space.y).reduce((a, b) => a + b, 0);
            return Math.abs(routeAvgX - otherRouteAvgX) <= Math.abs(routeAvgY - otherRouteAvgY) // mostly horizontal
                && routeAvgY > otherRouteAvgY; // lowest one
        });
    }
    getMapWidth() {
        return this.map.width;
    }
    getMapHeight() {
        return this.map.height;
    }
    /**
     * Set map size, depending on available screen size.
     * Player table will be placed left or bottom, depending on window ratio.
     */
    setAutoZoom() {
        if (!this.mapDiv.clientWidth) {
            setTimeout(() => this.setAutoZoom(), 200);
            return;
        }
        const MAP_WIDTH = this.getMapWidth();
        const MAP_HEIGHT = this.getMapHeight();
        const BOTTOM_RATIO = (MAP_WIDTH + DECK_WIDTH) / (MAP_HEIGHT + PLAYER_HEIGHT);
        const LEFT_RATIO = (PLAYER_WIDTH + MAP_WIDTH + DECK_WIDTH) / MAP_HEIGHT;
        const screenRatio = document.getElementById('game_play_area').clientWidth / (window.innerHeight - 80);
        const leftDistance = Math.abs(LEFT_RATIO - screenRatio);
        const bottomDistance = Math.abs(BOTTOM_RATIO - screenRatio);
        const left = leftDistance < bottomDistance || this.game.bga.players.isCurrentPlayerSpectator();
        this.game.setPlayerTablePosition(left);
        const gameWidth = (left ? PLAYER_WIDTH : 0) + MAP_WIDTH + DECK_WIDTH;
        const gameHeight = MAP_HEIGHT + (left ? 0 : PLAYER_HEIGHT * 0.75);
        const horizontalScale = document.getElementById('game_play_area').clientWidth / gameWidth;
        const verticalScale = (window.innerHeight - 80) / gameHeight;
        const fitWholeMap = this.game.bga.userPreferences.get(210) === 1;
        this.scale = Math.min(1, horizontalScale, fitWholeMap ? verticalScale : 1);
        this.resizedDiv.style.transform = this.scale === 1 ? '' : `scale(${this.scale})`;
        this.resizedDiv.style.marginBottom = `-${(1 - this.scale) * gameHeight}px`;
        this.setOutline();
    }
    /**
     * Get current zoom.
     */
    getZoom() {
        return this.scale;
    }
    /**
     * Highlight active destination.
     */
    setActiveDestination(destination, previousDestination = null) {
        if (previousDestination && destination && previousDestination.id === destination.id) {
            return;
        }
        this.replaceCityMarkerSet(this.activeDestinationCityElements, this.getDestinationCityElements(destination), 'selectedDestination');
    }
    /**
     * Highlight hovered route (when dragging train cars).
     */
    setHoveredRoute(route, valid = null, player = null, showWagons = true) {
        this.inMapZoomManager.setHoveredRoute(route);
        if (route) {
            this.getCityElements([route.from, route.to].filter(city => city > 0)).forEach(cityDiv => {
                cityDiv.dataset.hovered = 'true';
                cityDiv.dataset.valid = valid.toString();
            });
            if (valid && showWagons) {
                const chooseActionArgs = this.game.bga.states.getCurrentMainStateName() === 'chooseAction' ? this.game.gamedatas.gamestate.args : null;
                const shifted = chooseActionArgs && (chooseActionArgs.rightOfWayPending || (chooseActionArgs.legendaryCharacter === 1 && chooseActionArgs.legendaryCharacterState === 'using'));
                let claimerId = Number((player || this.game.getCurrentPlayer()).id);
                if (route?.bulletTrainSpaceIndex !== null && this.remainingBulletTrainCarCounters.getValue() > 0) {
                    claimerId = -1;
                }
                this.setWagons(route, claimerId, null, true, shifted ? (this.routeClaimCounts.get(route.id) ?? 0) : 0);
            }
        }
        else {
            const cityIds = Object.values(this.map.routes).flatMap(route => [route.from, route.to]).filter(city => city > 0);
            this.getCityElements(cityIds).forEach(cityDiv => cityDiv.dataset.hovered = 'false');
            // remove phantom wagons
            this.mapDiv.querySelectorAll('.wagon.phantom').forEach(spaceDiv => spaceDiv.parentElement.removeChild(spaceDiv));
        }
    }
    /**
     * Highlight hovered city (when dragging train cars).
     */
    setHoveredCity(city, valid = null) {
        this.inMapZoomManager.setHoveredCity(city);
        if (city) {
            if (valid) {
                this.setStation(city, this.game.getCurrentPlayer(), null, true);
            }
        }
        else {
            // remove phantom stations
            this.mapDiv.querySelectorAll('.station.phantom').forEach(spaceDiv => spaceDiv.parentElement.removeChild(spaceDiv));
        }
    }
    /**
     * Highlight cities of selectable destination.
     */
    setSelectableDestination(destination, visible) {
        this.setDestinationMarker(this.selectableDestinationCityElementsByDestination, destination, visible, 'selectable');
    }
    /**
     * Highlight cities of selected destination.
     */
    setSelectedDestination(destination, visible) {
        this.setDestinationMarker(this.selectedDestinationCityElementsByDestination, destination, visible, 'selected');
    }
    /**
     * Clear destination markers used only while choosing new tickets.
     */
    clearDestinationChoiceMarkers() {
        this.clearDestinationMarker(this.selectableDestinationCityElementsByDestination, 'selectable');
        this.clearDestinationMarker(this.selectedDestinationCityElementsByDestination, 'selected');
    }
    /**
     * Highlight cities player must connect for its objectives.
     */
    setDestinationsToConnect(destinations) {
        const cities = destinations.flatMap(destination => this.getDestinationCityElements(destination));
        this.replaceCityMarkerSet(this.toConnectCityElements, cities, 'toConnect');
    }
    /**
     * Highlight destination (on destination mouse over).
     */
    setHighligthedDestination(destination) {
        const visible = Boolean(destination).toString();
        const shadow = document.getElementById('map-destination-highlight-shadow');
        shadow.dataset.visible = visible;
        const cities = this.getDestinationCityElements(destination);
        if (destination) {
            shadow.dataset.from = '' + destination.from;
            shadow.dataset.to = '' + destination.to;
        }
        this.replaceCityMarkerSet(this.highlightedDestinationCityElements, cities, 'highlight');
    }
    getDestinationCityIds(destination) {
        if (!destination) {
            return [];
        }
        const to = Array.isArray(destination.to) ? destination.to : [destination.to];
        return Array.from(new Set([destination.from, ...to].filter(cityId => Number(cityId) > 0)));
    }
    getDestinationCityElements(destination) {
        const cityIds = this.getDestinationCityIds(destination);
        return cityIds.flatMap(cityId => {
            const cityElements = this.getCityElements([cityId]);
            const insetCityIds = this.map.code === 'japan' ? JAPAN_INSET_CITY_IDS[cityId] : null;
            if (!insetCityIds) {
                return cityElements;
            }
            const useInset = cityIds.every(id => insetCityIds.includes(id));
            // createCities places the main marker first, then the extra coordinates.
            return cityElements.filter((_, index) => index === (useInset ? 1 : 0));
        });
    }
    setDestinationMarker(markerMap, destination, visible, dataKey) {
        if (visible) {
            markerMap.set(destination.id, new Set(this.getDestinationCityElements(destination)));
        }
        else {
            markerMap.delete(destination.id);
        }
        this.renderCityMarkers(this.getCityElementsFromDestinationMarker(markerMap), dataKey);
    }
    clearDestinationMarker(markerMap, dataKey) {
        markerMap.clear();
        this.renderCityMarkers(new Set(), dataKey);
    }
    getCityElementsFromDestinationMarker(markerMap) {
        const cityElements = new Set();
        markerMap.forEach(markerCityElements => markerCityElements.forEach(cityElement => cityElements.add(cityElement)));
        return cityElements;
    }
    replaceCityMarkerSet(markerSet, cityElements, dataKey) {
        markerSet.clear();
        cityElements.forEach(cityElement => markerSet.add(cityElement));
        this.renderCityMarkers(markerSet, dataKey);
    }
    renderCityMarkers(markerCityElements, dataKey) {
        this.getCityElements(Object.keys(this.map.cities).map(Number)).forEach(cityDiv => {
            cityDiv.dataset[dataKey] = markerCityElements.has(cityDiv).toString();
        });
    }
    /**
     * Create the crosshair target when drag starts over the drag overlay.
     */
    overlayDragEnter(e) {
        if (!this.crosshairTarget) {
            this.crosshairTarget = document.createElement('div');
            this.crosshairTarget.id = 'map-drag-target';
            this.crosshairTarget.style.left = e.offsetX + 'px';
            this.crosshairTarget.style.top = e.offsetY + 'px';
            this.crosshairTarget.style.width = this.crosshairHalfSize * 2 + 'px';
            this.crosshairTarget.style.height = this.crosshairHalfSize * 2 + 'px';
            this.crosshairTarget.style.marginLeft = -(this.crosshairHalfSize + this.crosshairShift) + 'px';
            this.crosshairTarget.style.marginTop = -(this.crosshairHalfSize + this.crosshairShift) + 'px';
            this.dragOverlay.appendChild(this.crosshairTarget);
        }
    }
    /**
     * Move the crosshair target.
     */
    overlayDragMove(e) {
        if (this.crosshairTarget && e.target.id === this.dragOverlay.id) {
            this.crosshairTarget.style.left = e.offsetX + 'px';
            this.crosshairTarget.style.top = e.offsetY + 'px';
        }
    }
    /**
     * Create a div overlay when dragging starts.
     * This allow to create a crosshair target on it, and to make it shifted from mouse position.
     * In touch mode, crosshair must be shifted from finger to see the target. For this, the drag zones on the overlay are shifted in accordance.
     * If there isn't touch support, the crosshair is centered on the mouse.
     */
    addDragOverlay() {
        const id = 'map-drag-overlay';
        this.dragOverlay = document.createElement('div');
        this.dragOverlay.id = id;
        document.getElementById(`map`).appendChild(this.dragOverlay);
        this.crosshairHalfSize = CROSSHAIR_SIZE / this.game.getZoom();
        const touchDevice = 'ontouchstart' in window;
        this.crosshairShift = touchDevice ? this.crosshairHalfSize : 0;
        this.createRouteSpaces(id, 100 + this.crosshairShift, 100 + this.crosshairShift);
        this.dragOverlay.addEventListener('dragenter', e => this.overlayDragEnter(e));
        let debounceTimer = null;
        let lastEvent = null;
        this.dragOverlay.addEventListener('dragover', e => {
            lastEvent = e;
            if (!debounceTimer) {
                debounceTimer = setTimeout(() => {
                    this.overlayDragMove(lastEvent);
                    debounceTimer = null;
                }, 50);
            }
        });
    }
    /**
     * Detroy the div overlay when dragging ends.
     */
    removeDragOverlay() {
        this.crosshairTarget = null;
        document.getElementById(`map`).removeChild(this.dragOverlay);
        this.dragOverlay = null;
    }
    /**
     * Set outline for train cars on the map, according to preferences.
     */
    setOutline() {
        const preference = Number(this.game.bga.userPreferences.get(203));
        const outline = preference === 1 || (preference === 2 && this.mapDiv?.getBoundingClientRect().width < 1000);
        this.mapDiv.dataset.bigShadows = outline.toString();
    }
    setMapSpecificData() {
        if (this.map.code === 'legendaryasia') {
            this.mapDiv.insertAdjacentHTML('afterbegin', `
                <div class="mountain-train-car-counters">
                    ${this.players.map(player => `
                        <div class="mountain-train-car-counter">
                            <div class="icon train" data-player-color="${player.color}" data-color-blind-player-no="${player.playerNo}"></div> <span id="mountain-train-car-counter-${player.id}"></span>
                        </div>
                    `).join('')}
                </div>
            `);
            this.players.forEach(player => {
                const playerId = Number(player.id);
                this.mountainCarCounters[playerId] = new ebg.counter();
                this.mountainCarCounters[playerId].create(`mountain-train-car-counter-${playerId}`, { value: player.mapSpecificData.mountainTrains });
            });
        }
        if (this.map.code === 'japan') {
            this.mapDiv.insertAdjacentHTML('afterbegin', `
                <div class="remaining-bullet-train-car-counter">
                    <div class="bullet-train-icon"></div> <span id="remaining-bullet-train-car-counter"></span>
                </div>
            `);
            this.remainingBulletTrainCarCounters = new ebg.counter();
            this.remainingBulletTrainCarCounters.create(`remaining-bullet-train-car-counter`, { value: this.mapSpecificData.remainingBulletTrains });
            this.mapDiv.insertAdjacentHTML('afterbegin', `
                <div class="bullet-train-positions" style="--bottom: 363px; grid-template-columns: 115px;">
                    <div id="bullet-train-position-0" style="height: 42px;"></div>
                </div>
                <div class="bullet-train-positions" style="--column-count: 3; --bottom: 322px;">
                    ${[1, 2, 3].map(n => `<div id="bullet-train-position-${n}"></div>`).join('')}
                </div>
                <div class="bullet-train-positions" style="--column-count: 3; --bottom: 282px;">
                    ${[4, 5, 6].map(n => `<div id="bullet-train-position-${n}"></div>`).join('')}
                </div>
                <div class="bullet-train-positions" style="--column-count: 4; --bottom: 242px;">
                    ${[7, 8, 9, 10].map(n => `<div id="bullet-train-position-${n}"></div>`).join('')}
                </div>
                <div class="bullet-train-positions" style="--column-count: 5; --bottom: 202px;">
                    ${[11, 12, 13, 14, 15].map(n => `<div id="bullet-train-position-${n}"></div>`).join('')}
                </div>
                <div class="bullet-train-positions" style="--column-count: 5; --bottom: 162px;">
                    ${[16, 17, 18, 19, 20].map(n => `<div id="bullet-train-position-${n}"></div>`).join('')}
                </div>
                <div class="bullet-train-positions" style="--column-count: 5; --bottom: 122px;">
                    ${[21, 22, 23, 24, 25].map(n => `<div id="bullet-train-position-${n}"></div>`).join('')}
                </div>
                <div class="bullet-train-positions" style="--column-count: 5; --bottom: 82px;">
                    ${[26, 27, 28, 29, 30].map(n => `<div id="bullet-train-position-${n}"></div>`).join('')}
                </div>
            `);
            this.players.forEach(player => this.setBulletTrainPosition(Number(player.id), player.mapSpecificData.bulletTrainPosition));
        }
        if (this.map.code === 'pennsylvania') {
            this.game.createPlayerZones(_('Remaining Stock Shares'));
            const tableZone = this.game.getPlayerZoneContentElement('table');
            Object.entries(this.mapSpecificData.remainingStockShareCards ?? {}).forEach(([type, cards]) => {
                this.addStockSharePile(tableZone, Number(type), cards);
            });
            this.players.forEach(player => {
                const playerZone = this.game.getPlayerZoneContentElement(player.id);
                const cardsByType = player.mapSpecificData.stockShareCards ?? {};
                if (Number(player.id) === Number(this.game.bga.players.getCurrentPlayerId())) {
                    Object.entries(cardsByType).forEach(([type, cards]) => {
                        this.addStockSharePile(playerZone, Number(type), cards);
                    });
                }
                else {
                    const count = Object.values(cardsByType).reduce((total, cards) => total + cards.length, 0);
                    this.addStockSharePile(playerZone, null, [], count);
                }
            });
        }
        if (this.map.code === 'uk') {
            this.game.createPlayerZones(_('Available Technologies'));
            const tableZone = this.game.getPlayerZoneContentElement('table');
            Object.entries(this.mapSpecificData.remainingTechnologyCards ?? {}).forEach(([type, count]) => {
                this.addTechnologyCard(tableZone, Number(type), count);
            });
            this.players.forEach(player => {
                const playerZone = this.game.getPlayerZoneContentElement(player.id);
                (player.mapSpecificData.technologyCards ?? []).forEach(type => this.addTechnologyCard(playerZone, type));
            });
        }
        if (this.map.useTrackBedPieces) {
            this.game.createPlayerZones(_('Remaining Track Pieces'), false);
            const tableZone = this.game.getPlayerZoneContentElement('table');
            tableZone.insertAdjacentHTML('beforeend', `
                <div id="remaining-track-pieces">
                    ${[2, 3, 4, 5].map(length => `
                        <div class="track-piece-supply-column">
                            <div class="track-piece-supply-heading">${_('${length}-space tracks').replace('${length}', String(length))}</div>
                            ${[1, 2, 3, 4, 5, 6, 7, 8].map(color => `
                                <div id="track-piece-supply-${color}-${length}" class="track-piece-supply" data-color="${color}" data-length="${length}">
                                    <div class="track-piece" data-color="${color}" data-length="${length}" aria-hidden="true"></div>
                                    <span class="track-piece-count"></span>
                                </div>
                            `).join('')}
                        </div>
                    `).join('')}
                </div>
            `);
            [2, 3, 4, 5].forEach(length => {
                [1, 2, 3, 4, 5, 6, 7, 8].forEach(color => {
                    this.setRemainingTrackPieceCount(color, length, this.mapSpecificData.remainingTrackPieces?.[color]?.[length] ?? 0);
                });
            });
        }
        if (this.map.useBonusCards) {
            this.game.createPlayerZones(_('Bonus cards'), false);
            const tableZone = this.game.getPlayerZoneContentElement('table');
            (this.mapSpecificData.bonusCards ?? []).forEach(type => this.addNorthernLightsBonusCard(tableZone, type));
        }
    }
    setRemainingTrackPieceCount(color, length, count) {
        var _a, _b;
        (_b = ((_a = this.mapSpecificData).remainingTrackPieces ?? (_a.remainingTrackPieces = {})))[color] ?? (_b[color] = {});
        this.mapSpecificData.remainingTrackPieces[color][length] = count;
        const pile = document.getElementById(`track-piece-supply-${color}-${length}`);
        if (pile) {
            pile.querySelector('.track-piece-count').textContent = String(count);
            pile.classList.toggle('empty', count === 0);
            const label = `${getColor(color, 'route')}, ${_('${length}-space tracks').replace('${length}', String(length))}: ${count}`;
            pile.title = label;
            pile.setAttribute('aria-label', label);
        }
    }
    addNorthernLightsBonusCard(zone, type, badge) {
        const bonuses = [
            [_('Call of the wild'), _('The player with the most Locomotives in hand scores 5 points. Each pair of Train Car cards of the same color also counts as a Locomotive.')],
            [_('Capital investment'), _('The player with the most completed tickets to Stockholm, Copenhagen, Oslo and Helsinki scores 7 points.')],
            [_('Cost efficiency'), _('The player with the most plastic trains left scores 7 points.')],
            [_('Small steps strategist'), _('The player who claimed the most one-space routes scores 10 points.')],
            [_('Nordic Express'), _('The player with the longest continuous path scores 10 points. The path may include loops and pass through the same city several times, but each route can only be used once.')],
            [_('Local network'), _('The player with the most completed tickets worth 5 points or less scores 10 points.')],
            [_('International tycoon'), _('The player with the most different countries connected by their routes scores 12 points. There are 9 countries on the board, identified by their flags.')],
            [_('Polar Express'), _('The player with the most completed tickets to at least one city inside the Arctic Circle scores 12 points.')],
            [_('Snowplow award'), _('The player with the most claimed routes connecting at least one city inside the Arctic Circle scores 12 points.')],
            [_('Ferry Master'), _('The player with the most claimed ferry routes scores 12 points.')],
            [_('The wild west'), _('The player with the most claimed routes connecting at least one Norwegian city scores 7 points.')],
        ];
        const [name, description] = bonuses[type];
        const backgroundPosition = `${type * 10}% 0%`;
        const card = document.createElement('div');
        card.className = 'northernlights-bonus-card';
        card.id = badge?.id ?? `northernlights-bonus-card-${type}`;
        if (badge?.animate) {
            card.classList.add('bonus-card', 'bonus-card-icon');
        }
        card.dataset.type = String(type);
        card.dataset.name = name;
        card.setAttribute('role', 'img');
        card.setAttribute('aria-label', `${name}: ${description}`);
        card.style.backgroundPosition = backgroundPosition;
        zone.appendChild(card);
        this.game.setTooltip(card.id, `
            <strong>${name}</strong><br>${description}<br>${_('All tied players score the bonus points.')}
            ${badge ? `<div class="northernlights-bonus-card" style="background-position: ${backgroundPosition}"></div>` : ''}
        `);
    }
    addTechnologyCard(zone, type, count) {
        const card = document.createElement('div');
        card.className = 'technology-card';
        card.dataset.type = String(type);
        card.id = `technology-card-${zone.closest('.player-zone').id}-${type}`;
        zone.appendChild(card);
        if (count !== undefined) {
            const counter = document.createElement('span');
            counter.className = 'technology-card-count';
            counter.textContent = String(count);
            card.appendChild(counter);
        }
        const [name, description] = this.UK_TECHNOLOGIES[type] ?? [];
        if (name) {
            card.dataset.name = name;
            this.game.setTooltip(card.id, `<strong>${name}</strong><br><br>${description}`);
        }
    }
    technologyCardBought(playerId, type, remainingCount) {
        var _a;
        const tableCard = this.game.getPlayerZoneContentElement('table').querySelector(`.technology-card[data-type="${type}"]`);
        tableCard?.querySelector('.technology-card-count')?.replaceChildren(String(remainingCount));
        const player = this.players.find(player => Number(player.id) === playerId);
        ((_a = player.mapSpecificData).technologyCards ?? (_a.technologyCards = [])).push(type);
        this.addTechnologyCard(this.game.getPlayerZoneContentElement(playerId), type);
    }
    technologyCardReturned(playerId, type, remainingCount) {
        const tableCard = this.game.getPlayerZoneContentElement('table').querySelector(`.technology-card[data-type="${type}"]`);
        tableCard?.querySelector('.technology-card-count')?.replaceChildren(String(remainingCount));
        const player = this.players.find(player => Number(player.id) === playerId);
        player.mapSpecificData.technologyCards = (player.mapSpecificData.technologyCards ?? []).filter(cardType => cardType !== type);
        this.game.getPlayerZoneContentElement(playerId).querySelector(`.technology-card[data-type="${type}"]`)?.remove();
    }
    technologyCardsExpired(types) {
        const tableZone = this.game.getPlayerZoneContentElement('table');
        types.forEach(type => {
            if (this.mapSpecificData.remainingTechnologyCards) {
                this.mapSpecificData.remainingTechnologyCards[type] = 0;
            }
            tableZone.querySelector(`.technology-card[data-type="${type}"] .technology-card-count`)?.replaceChildren('0');
        });
    }
    addStockSharePile(zone, type, cards, hiddenCount) {
        const count = hiddenCount ?? cards.length;
        if (!count) {
            return;
        }
        const pile = document.createElement('div');
        pile.className = 'stock-shares-pile';
        if (type !== null) {
            pile.dataset.type = String(type);
        }
        const card = document.createElement('div');
        card.className = 'stock-shares-card';
        if (type !== null) {
            card.dataset.type = String(type);
            const points = this.mapSpecificData.shareStockPoints?.[type] ?? [];
            const pointsTable = document.createElement('div');
            pointsTable.className = 'stock-shares-points';
            points.forEach((score, rank) => {
                const row = document.createElement('div');
                row.classList.add('stock-shares-points-row', 'stock-shares-line');
                row.innerHTML = `<span>${rank + 1}</span><span class="red">${score}</span>`;
                pointsTable.appendChild(row);
            });
            card.appendChild(pointsTable);
            const number = document.createElement('span');
            number.classList.add('stock-shares-number', 'stock-shares-line');
            number.innerHTML = `<span class="red">${cards[0]}</span> / ${type}`;
            card.appendChild(number);
        }
        pile.appendChild(card);
        const counter = document.createElement('span');
        counter.className = 'stock-shares-count';
        counter.textContent = String(count);
        pile.appendChild(counter);
        zone.appendChild(pile);
    }
    revealStockShares() {
        if (this.map.code !== 'pennsylvania') {
            return;
        }
        this.players.forEach(player => {
            if (Number(player.id) === Number(this.game.bga.players.getCurrentPlayerId())) {
                return;
            }
            const playerZone = this.game.getPlayerZoneContentElement(player.id);
            playerZone.querySelectorAll('.stock-shares-pile').forEach(pile => pile.remove());
            Object.entries(player.mapSpecificData.stockShareCards ?? {}).forEach(([type, cards]) => {
                this.addStockSharePile(playerZone, Number(type), cards);
            });
        });
    }
    stockShareTaken(args) {
        var _a, _b, _c, _d;
        this.mapSpecificData.remainingStockShareCards?.[args.type]?.shift();
        const tableZone = this.game.getPlayerZoneContentElement('table');
        const tablePile = tableZone.querySelector(`.stock-shares-pile[data-type="${args.type}"]`);
        if (args.remainingCount === 0) {
            tablePile?.remove();
        }
        else if (tablePile) {
            tablePile.querySelector('.stock-shares-number .red').textContent = String(args.nextCardNumber);
            tablePile.querySelector('.stock-shares-count').textContent = String(args.remainingCount);
        }
        if (args.playerId === null) {
            const dummyCards = (_a = this.mapSpecificData).stockShareCardsDummy ?? (_a.stockShareCardsDummy = {});
            (dummyCards[_b = args.type] ?? (dummyCards[_b] = [])).push(args.cardNumber);
            return;
        }
        const player = this.players.find(player => Number(player.id) === args.playerId);
        const playerCards = (_c = player.mapSpecificData).stockShareCards ?? (_c.stockShareCards = {});
        const cardsOfType = playerCards[_d = args.type] ?? (playerCards[_d] = []);
        cardsOfType.push(args.cardNumber);
        const playerZone = this.game.getPlayerZoneContentElement(args.playerId);
        if (args.playerId === Number(this.game.bga.players.getCurrentPlayerId())) {
            const pile = playerZone.querySelector(`.stock-shares-pile[data-type="${args.type}"]`);
            if (pile) {
                pile.querySelector('.stock-shares-count').textContent = String(args.ownerTypeCount);
            }
            else {
                this.addStockSharePile(playerZone, args.type, cardsOfType);
            }
        }
        else {
            const pile = playerZone.querySelector('.stock-shares-pile');
            if (pile) {
                pile.querySelector('.stock-shares-count').textContent = String(args.ownerTotalCount);
            }
            else {
                this.addStockSharePile(playerZone, null, [], args.ownerTotalCount);
            }
        }
    }
    setMountainTrains(playerId, number) {
        this.mountainCarCounters[playerId].toValue(number);
    }
    setRemainingBulletTrains(number) {
        this.remainingBulletTrainCarCounters.toValue(number);
    }
    setBulletTrainPosition(playerId, position) {
        let marker = document.getElementById(`bullet-train-position-marker-${playerId}`);
        if (!marker) {
            marker = document.createElement('div');
            marker.id = `bullet-train-position-marker-${playerId}`;
            marker.classList.add('bullet-train-position-marker');
            marker.style.setProperty('--player-color', '#' + this.game.bga.players.getPlayerById(playerId)?.color);
        }
        document.getElementById(`bullet-train-position-${position}`).appendChild(marker);
    }
}

/**
 * Player table : train car et destination cards.
 */
class PlayerTable {
    constructor(game, player, trainCars, destinations, completedDestinations) {
        let html = `
            <div id="player-table" class="player-table">
                <div id="player-table-${player.id}-destinations" class="player-table-destinations"></div>
                <div id="player-table-${player.id}-train-cars" class="player-table-train-cars"></div>
            </div>
        `;
        document.getElementById('resized').insertAdjacentHTML('beforeend', html);
        this.playerDestinations = new PlayerDestinations(game, player, destinations, completedDestinations);
        this.playerTrainCars = new PlayerTrainCars(game, player, trainCars);
    }
    /**
     * Place player table to the left or the bottom of the map.
     */
    setPosition(left) {
        const playerHandDiv = document.getElementById(`player-table`);
        if (left) {
            document.getElementById('main-line').prepend(playerHandDiv);
        }
        else {
            document.getElementById('resized').appendChild(playerHandDiv);
        }
        playerHandDiv.classList.toggle('left', left);
        this.playerTrainCars.setPosition(left);
    }
    addDestinations(destinations, originStock) {
        this.playerDestinations.addDestinations(destinations, originStock);
    }
    removeDestination(destinationId) {
        this.playerDestinations.removeDestination(destinationId);
    }
    markDestinationComplete(destination, destinationRoutes, stationCityIds = []) {
        this.playerDestinations.markDestinationComplete(destination, destinationRoutes, stationCityIds);
    }
    addTrainCars(trainCars, from) {
        this.playerTrainCars.addTrainCars(trainCars, from);
    }
    removeCards(removeCards) {
        this.playerTrainCars.removeCards(removeCards);
    }
    setDraggable(draggable) {
        this.playerTrainCars.setDraggable(draggable);
    }
    setSelectable(selectable) {
        this.playerTrainCars.setSelectable(selectable);
    }
    setSelectableTrainCarColors(route, possibleColors = null) {
        this.playerTrainCars.setSelectableTrainCarColors(route, possibleColors);
    }
    setSelectableTrainCarColorsForStation(city, possibleColors = null) {
        this.playerTrainCars.setSelectableTrainCarColorsForStation(city, possibleColors);
    }
    getSelectedColor() {
        return this.playerTrainCars.getSelectedColor();
    }
    updateColorBlindRotation() {
        return this.playerTrainCars.updateColorBlindRotation();
    }
}

class DistributionResult {
    constructor(distributionCards, auto = false, ferryCards = 0) {
        this.auto = auto;
        this.ferryCards = ferryCards;
        this.cardIds = distributionCards.flat();
        const hasColorCards = Object.entries(distributionCards).some(([type, cards]) => Number(type) > 0 && Number(type) < 99 && cards.length > 0);
        this.locomotivesOnly = !hasColorCards;
    }
}
class DistributionPopin {
    constructor(trainCarsHand, claimingRoute, cost, canUseLocomotives, ferryCardsCount = 0) {
        this.trainCarsHand = trainCarsHand;
        this.claimingRoute = claimingRoute;
        this.cost = cost;
        this.canUseLocomotives = canUseLocomotives;
        this.ferryCardsCount = ferryCardsCount;
        this.distributionCards = [];
        this.selectedFerryCards = [];
    }
    show(title) {
        if (this.claimingRoute.route.canPayFerriesWithAnySetOfCards > 0) {
            return this.showMatchingFerrySets(title);
        }
        this.distributionCards = [];
        this.selectedFerryCards = [];
        return new Promise(resolve => {
            const distributionDlg = new ebg.popindialog();
            distributionDlg.create('distributionPopin');
            distributionDlg.setTitle(title);
            const isFerry = this.claimingRoute.route.ferryWaves > 0;
            const locomotiveCards = this.canUseLocomotives ? this.trainCarsHand.filter(card => card.type == 0).slice(0, this.cost) : [];
            let minLocomotives = isFerry || this.claimingRoute.route.canPayWithAnySetOfCards > 0 ? 0 : this.claimingRoute.route.locomotives;
            const maxLocomotives = this.canUseLocomotives ? locomotiveCards.length : 0;
            const showLocomotives = this.canUseLocomotives ? (minLocomotives > 0 || maxLocomotives > 0) : false;
            let colorCards = null;
            let minColorCards = 0;
            let maxColorCards = 0;
            if (this.claimingRoute.color > 0) {
                colorCards = this.trainCarsHand.filter(card => card.type == this.claimingRoute.color).slice(0, this.cost);
                minColorCards = isFerry || this.claimingRoute.route.canPayWithAnySetOfCards > 0 ? 0 : Math.max(0, Math.min(colorCards.length, this.cost - minLocomotives, this.cost - maxLocomotives));
                maxColorCards = Math.min(isFerry ? this.cost - this.claimingRoute.route.ferryWaves : this.cost - this.claimingRoute.route.locomotives, colorCards.length);
                if (!isFerry && !this.claimingRoute.route.canPayWithAnySetOfCards && maxColorCards < this.cost) {
                    minLocomotives = Math.min(maxLocomotives, this.cost - maxColorCards);
                }
            }
            const showColorCards = this.claimingRoute.color > 0 && (minColorCards > 0 || maxColorCards > 0);
            const locomotiveCardsToDisplay = locomotiveCards.slice(0, maxLocomotives);
            const colorCardsToDisplay = colorCards?.slice(0, maxColorCards);
            const singleCards = [...locomotiveCardsToDisplay, ...(colorCardsToDisplay ?? [])];
            const otherCardsForSet = this.trainCarsHand.filter(card => !singleCards.some(sc => sc.id == card.id));
            const showSet = this.claimingRoute.route.canPayWithAnySetOfCards > 0 && otherCardsForSet.length >= this.claimingRoute.route.canPayWithAnySetOfCards;
            const showUseMaximum = !isFerry && !(this.claimingRoute.route.canPayWithAnySetOfCards > 0);
            let html = this.routeSpacePreview();
            if (showLocomotives) {
                this.distributionCards[0] = [];
                if (this.claimingRoute.route.locomotives) {
                    html += `${_('${number} locomotives required').replace('${number}', `${this.claimingRoute.route.locomotives}`)}<br>`;
                }
                html += this.cardSection(locomotiveCardsToDisplay, showUseMaximum ? 0 : null);
            }
            if (showColorCards) {
                this.distributionCards[this.claimingRoute.color] = [];
                html += this.cardSection(colorCardsToDisplay, showUseMaximum ? this.claimingRoute.color : null);
            }
            if (this.claimingRoute.route.canPayWithAnySetOfCards > 0) {
                this.distributionCards[99] = [];
                html += `${_('Any set of ${number} cards').replace('${number}', `${this.claimingRoute.route.canPayWithAnySetOfCards}`)}<br>` + this.cardSection(otherCardsForSet, null);
            }
            if (isFerry && this.ferryCardsCount > 0) {
                html += `<div class="ferry-card-selection">
                    ${Array.from({ length: Math.min(this.ferryCardsCount, this.claimingRoute.route.ferryWaves) }, (unused, index) => `<div role="button" id="distribution-ferry-${index}" class="icon ferry-card-icon selectable"></div>`).join('')}
                </div><hr/>`;
            }
            html += `
                <div>
                    <button id="confirmDistribution-btn" class="bgabutton bgabutton_blue" style="width: auto;">${_('Confirm')}</button>
                    <button id="cancelDistribution-btn" class="bgabutton bgabutton_gray" style="width: auto;">${_('Cancel')}</button>
                </div>
            `;
            distributionDlg.setContent(html);
            distributionDlg.show();
            if (showLocomotives) {
                locomotiveCardsToDisplay.forEach((card, index) => {
                    const element = document.getElementById(`distribution-${card.id}`);
                    if (index < minLocomotives) {
                        element.classList.add('selected', 'grayed');
                        this.distributionCards[0].push(card.id);
                    }
                    else {
                        element.classList.add('selectable');
                        element.addEventListener('click', () => this.onDistributionCardClick(card.id, 0));
                        if (this.claimingRoute.distribution?.includes(card.id)) {
                            element.classList.add('selected');
                            this.distributionCards[0].push(card.id);
                        }
                    }
                });
                if (showUseMaximum) {
                    document.getElementById(`use-maximum-${0}-btn`).addEventListener('click', () => this.useMaximum(0));
                }
            }
            if (showColorCards) {
                colorCardsToDisplay.forEach((card, index) => {
                    const element = document.getElementById(`distribution-${card.id}`);
                    if (index < minColorCards) {
                        element.classList.add('selected', 'grayed');
                        this.distributionCards[this.claimingRoute.color].push(card.id);
                    }
                    else {
                        element.classList.add('selectable');
                        element.addEventListener('click', () => this.onDistributionCardClick(card.id, this.claimingRoute.color));
                        if (this.claimingRoute.distribution?.includes(card.id)) {
                            element.classList.add('selected');
                            this.distributionCards[this.claimingRoute.color].push(card.id);
                        }
                    }
                });
                if (showUseMaximum) {
                    document.getElementById(`use-maximum-${this.claimingRoute.color}-btn`).addEventListener('click', () => this.useMaximum(this.claimingRoute.color));
                }
            }
            if (showSet) {
                otherCardsForSet.forEach(card => {
                    const element = document.getElementById(`distribution-${card.id}`);
                    element.classList.add('selectable');
                    element.addEventListener('click', () => this.onDistributionCardClick(card.id, 99));
                });
            }
            if (isFerry) {
                Array.from({ length: Math.min(this.ferryCardsCount, this.claimingRoute.route.ferryWaves) }, (_, index) => index).forEach(index => {
                    document.getElementById(`distribution-ferry-${index}`).addEventListener('click', () => this.onFerryCardClick(index));
                });
            }
            this.updateSelection();
            const closeFn = (result) => { resolve(result ? new DistributionResult(result, false, this.selectedFerryCards.length) : null); distributionDlg.destroy(); };
            distributionDlg.replaceCloseCallback(() => closeFn(null));
            document.getElementById('confirmDistribution-btn').addEventListener('click', () => closeFn(this.distributionCards));
            document.getElementById('cancelDistribution-btn').addEventListener('click', () => closeFn(null));
            if (!isFerry && (minLocomotives + minColorCards) === this.cost) {
                // all possible cards are preselected, meaning the player doesn't have a choice
                resolve(new DistributionResult(this.distributionCards, true));
                distributionDlg.destroy();
            }
        });
    }
    showMatchingFerrySets(title) {
        this.distributionCards = [];
        this.selectedFerryCards = [];
        return new Promise(resolve => {
            const dialog = new ebg.popindialog();
            dialog.create('distributionPopin');
            dialog.setTitle(title);
            let html = `<p>${_('Each ferry Locomotive symbol can be paid with a Locomotive or a set of ${number} cards of the same color. The remaining spaces require cards of one color, with Locomotives as wild cards.')
                .replace('${number}', String(this.claimingRoute.route.canPayFerriesWithAnySetOfCards))}</p>`;
            html += this.routeSpacePreview();
            const displayedCards = [];
            for (let color = 0; color <= 8; color++) {
                const cards = this.trainCarsHand.filter(card => card.type === color && (color > 0 || this.canUseLocomotives));
                this.distributionCards[color] = [];
                if (!cards.length) {
                    continue;
                }
                displayedCards.push(...cards);
                html += this.cardSection(cards, null);
            }
            html += `<button id="confirmDistribution-btn" class="bgabutton bgabutton_blue">${_('Confirm')}</button>
                <button id="cancelDistribution-btn" class="bgabutton bgabutton_gray">${_('Cancel')}</button>`;
            dialog.setContent(html);
            dialog.show();
            displayedCards.forEach(card => {
                const element = document.getElementById(`distribution-${card.id}`);
                const matchingCardsInHand = this.trainCarsHand.filter(handCard => handCard.type === card.type).length;
                if (card.type !== 0 && card.type !== this.claimingRoute.color && matchingCardsInHand < this.claimingRoute.route.canPayFerriesWithAnySetOfCards) {
                    element.classList.add('grayed');
                    element.title = _('Not enough cards of this color to make a ferry pair');
                    return;
                }
                element.classList.add('selectable');
                element.addEventListener('click', () => this.onDistributionCardClick(card.id, card.type));
                if (this.claimingRoute.distribution?.includes(card.id)) {
                    element.classList.add('selected');
                    this.distributionCards[card.type].push(card.id);
                }
            });
            const close = (confirm) => {
                resolve(confirm ? new DistributionResult(this.distributionCards) : null);
                dialog.destroy();
            };
            dialog.replaceCloseCallback(() => close(false));
            document.getElementById('cancelDistribution-btn').addEventListener('click', () => close(false));
            document.getElementById('confirmDistribution-btn').addEventListener('click', () => close(true));
            this.updateSelection();
        });
    }
    matchingFerrySelection() {
        const counts = Array.from({ length: 9 }, (_, color) => this.distributionCards[color]?.length ?? 0);
        const size = this.claimingRoute.route.canPayFerriesWithAnySetOfCards;
        const required = this.claimingRoute.route.locomotives;
        const baseColor = this.claimingRoute.color;
        const regularSpaces = this.cost - required;
        const selected = counts.reduce((sum, count) => sum + count, 0);
        if (regularSpaces < 0) {
            return { payments: [], incomplete: [], total: 0, valid: false };
        }
        let best = null;
        // Try the possible splits of locomotives and base-color cards. A ferry set
        // is built only from cards of one color, and can fill only a ferry symbol.
        for (let ferryLocomotives = 0; ferryLocomotives <= Math.min(counts[0], required); ferryLocomotives++) {
            for (let regularCards = 0; regularCards <= Math.min(baseColor > 0 ? counts[baseColor] : 0, regularSpaces); regularCards++) {
                const regularLocomotives = Math.min(counts[0] - ferryLocomotives, regularSpaces - regularCards);
                const sets = [];
                for (let type = 1; type <= 8; type++) {
                    const available = counts[type] - (type === baseColor ? regularCards : 0);
                    for (let index = 0; index < Math.floor(available / size) && sets.length < required - ferryLocomotives; index++) {
                        sets.push(Array(size).fill(type));
                    }
                }
                const payments = Array.from({ length: this.cost }, () => []);
                for (let index = 0; index < ferryLocomotives; index++) {
                    payments[index] = [0];
                }
                sets.forEach((set, index) => { payments[ferryLocomotives + index] = set; });
                for (let index = 0; index < regularLocomotives; index++) {
                    payments[required + index] = [0];
                }
                for (let index = 0; index < regularCards; index++) {
                    payments[required + regularLocomotives + index] = [baseColor];
                }
                const total = payments.filter(payment => payment.length > 0).length;
                const used = ferryLocomotives + regularLocomotives + regularCards + sets.length * size;
                const unassigned = selected - used;
                const candidate = { payments, total, valid: total === this.cost && unassigned === 0, unassigned };
                if (!best || candidate.total > best.total || (candidate.total === best.total && candidate.unassigned < best.unassigned)) {
                    best = candidate;
                }
            }
        }
        const remaining = [...counts];
        best.payments.forEach(payment => payment.forEach(type => remaining[type]--));
        const incomplete = Array(this.cost).fill(false);
        for (let type = 0; type <= 8; type++) {
            while (remaining[type] > 0) {
                const emptyFerry = best.payments.findIndex((payment, index) => index < required && payment.length === 0);
                const emptyRegular = best.payments.findIndex((payment, index) => index >= required && payment.length === 0);
                const target = emptyFerry >= 0 ? emptyFerry : emptyRegular >= 0 ? emptyRegular : Math.max(0, required - 1);
                if (!best.payments[target]) {
                    break;
                }
                const cardsToShow = Math.min(remaining[type], target < required && type > 0 ? size : 1);
                best.payments[target].push(...Array(cardsToShow).fill(type));
                incomplete[target] = true;
                remaining[type] -= cardsToShow;
            }
        }
        return { payments: best.payments, incomplete, total: best.total, valid: best.valid };
    }
    cardSection(cards, colorForUseMaximum) {
        return `
            <div style="display: flex; justify-content: space-between; align-items: center;">
                <div>${cards.map(card => `<div class="train-car-color icon" data-color="${card.type}" id="distribution-${card.id}"></div>`).join('')}</div>
                ${colorForUseMaximum !== null ? `<div><button id="use-maximum-${colorForUseMaximum}-btn" class="bgabutton bgabutton_gray" style="width: auto;">${_('Use maximum of ${color}').replace('${color}', `<div class="train-car-color icon" data-color="${colorForUseMaximum}"></div>`)}</button></div>` : ''}
            </div><hr/>
        `;
    }
    routeSpacePreview() {
        const route = this.claimingRoute.route;
        const routeLength = route.spaces?.length ?? this.cost;
        const spaces = Math.max(routeLength, this.cost);
        return `<div class="distribution-route-preview" data-color="${this.claimingRoute.color}">
            <div id="distribution-route-spaces" class="distribution-route-spaces" aria-live="polite">
                ${Array.from({ length: spaces }, (unused, index) => {
            const extra = index >= routeLength;
            const logoType = extra ? 'extra-tunnel' : index < (route.ferryWaves || 0) ? 'ferry-wave' : index < route.locomotives ? 'locomotive' : 'regular';
            const label = extra ? _('Extra tunnel card') : index < (route.ferryWaves || 0) ? _('Wave space') : index < route.locomotives ? _('Locomotive space') : _('Route space');
            return `<div class="distribution-route-slot">
                        <div class="distribution-route-space${extra ? ' extra' : ''}" title="${label}" aria-label="${label} ${index + 1}"><span class="distribution-space-logo" data-type="${logoType}" aria-hidden="true"></span></div>
                        <div class="distribution-space-cards"></div>
                    </div>`;
        }).join('')}
            </div>
        </div>`;
    }
    updateRouteSpacePreview() {
        const spaces = Array.from(document.querySelectorAll('#distribution-route-spaces .distribution-route-space'));
        document.querySelectorAll('#distribution-route-spaces .distribution-ferry-pair').forEach(element => element.remove());
        const payments = [];
        const card = (type) => `<span class="train-car-color icon" data-color="${type}"></span>`;
        const route = this.claimingRoute.route;
        if (route.canPayFerriesWithAnySetOfCards) {
            const selection = this.matchingFerrySelection();
            spaces.forEach((space, index) => {
                const payment = selection.payments[index] || [];
                space.parentElement.querySelector('.distribution-space-cards').innerHTML = payment.map(card).join('');
                space.classList.toggle('paid', payment.length > 0 && !selection.incomplete[index]);
                space.classList.toggle('incomplete', Boolean(selection.incomplete[index]));
            });
            return;
        }
        const locomotiveCards = this.distributionCards[0] || [];
        let colorCards = this.claimingRoute.color > 0 ? (this.distributionCards[this.claimingRoute.color] || []) : [];
        let setCards = [];
        if (route.canPayWithAnySetOfCards) {
            const size = route.canPayWithAnySetOfCards;
            const ids = this.distributionCards[99] || [];
            setCards = Array.from({ length: Math.ceil(ids.length / size) }, (_, index) => ids.slice(index * size, (index + 1) * size).map(id => card(this.trainCarsHand.find(trainCar => trainCar.id === id).type)));
        }
        let locomotiveIndex = 0;
        let setIndex = 0;
        const ferryCardsUsed = this.selectedFerryCards.length;
        const coveredWaves = Math.min(route.ferryWaves || 0, ferryCardsUsed * 2, Math.max(ferryCardsUsed, this.cost - this.getSelectedCardCount()));
        const doubleCoveredCards = Math.max(0, coveredWaves - ferryCardsUsed);
        const pairedWaveStarts = [];
        for (let index = 0; index < spaces.length; index++) {
            if (index < coveredWaves) {
                if (index < doubleCoveredCards * 2) {
                    payments[index] = [];
                    if (index % 2 === 0) {
                        pairedWaveStarts.push(index);
                    }
                }
                else {
                    payments[index] = [`<span class="icon ferry-card-icon" title="${_('Ferry card')}"></span>`];
                }
            }
            else if (index < route.locomotives || index < (route.ferryWaves || 0)) {
                if (locomotiveIndex < locomotiveCards.length) {
                    payments[index] = [card(0)];
                    locomotiveIndex++;
                }
                else if (setIndex < setCards.length) {
                    payments[index] = setCards[setIndex++];
                }
            }
        }
        const remaining = [
            ...locomotiveCards.slice(locomotiveIndex).map(() => [card(0)]),
            ...colorCards.map(() => [card(this.claimingRoute.color)]),
            ...setCards.slice(setIndex),
        ];
        for (let index = 0; index < spaces.length && remaining.length; index++) {
            if (!payments[index]) {
                payments[index] = remaining.shift();
            }
        }
        spaces.forEach((space, index) => {
            space.parentElement.querySelector('.distribution-space-cards').innerHTML = (payments[index] || []).join('');
            space.classList.toggle('paid', index < coveredWaves || Boolean(payments[index]));
        });
        pairedWaveStarts.forEach(index => {
            spaces[index].parentElement.insertAdjacentHTML('beforeend', `<span class="distribution-ferry-pair" title="${_('Ferry card covering two waves')}"><span class="icon ferry-card-icon"></span></span>`);
        });
    }
    getSelectedCardCount(locomotivesAndSetOnly = false) {
        let value = this.distributionCards[0]?.length ?? 0;
        if (!locomotivesAndSetOnly && this.claimingRoute.color !== 0) {
            value += this.distributionCards[this.claimingRoute.color]?.length ?? 0;
        }
        if (this.claimingRoute.route.canPayWithAnySetOfCards && this.distributionCards[99]) {
            value += Math.floor(this.distributionCards[99].length / this.claimingRoute.route.canPayWithAnySetOfCards);
        }
        return value;
    }
    maximumUsefulFerryCards() {
        const uncoveredSpaces = Math.max(0, this.cost - this.getSelectedCardCount());
        return Math.ceil(Math.min(this.claimingRoute.route.ferryWaves, uncoveredSpaces) / 2);
    }
    refreshFerryCards() {
        const maximum = this.maximumUsefulFerryCards();
        while (this.selectedFerryCards.length > maximum) {
            const index = this.selectedFerryCards.pop();
            document.getElementById(`distribution-ferry-${index}`).classList.remove('selected');
        }
        for (let index = 0; index < Math.min(this.ferryCardsCount, this.claimingRoute.route.ferryWaves); index++) {
            const element = document.getElementById(`distribution-ferry-${index}`);
            const available = this.selectedFerryCards.includes(index) || this.selectedFerryCards.length < maximum;
            element.classList.toggle('selectable', available);
            element.classList.toggle('grayed', !available);
        }
    }
    updateSelection() {
        if (this.claimingRoute.route.ferryWaves > 0) {
            this.refreshFerryCards();
        }
        this.updateRouteSpacePreview();
        if (this.claimingRoute.route.canPayFerriesWithAnySetOfCards > 0) {
            const { valid } = this.matchingFerrySelection();
            document.getElementById('confirmDistribution-btn').disabled = !valid;
            return;
        }
        const selectedCardCount = this.getSelectedCardCount();
        const isFerry = this.claimingRoute.route.ferryWaves > 0;
        const ferryCardValue = isFerry
            ? Math.min(2 * this.selectedFerryCards.length, this.claimingRoute.route.ferryWaves, Math.max(0, this.cost - selectedCardCount))
            : 0;
        const total = selectedCardCount + ferryCardValue;
        const validCount = isFerry
            ? total === this.cost && this.selectedFerryCards.length === Math.ceil(ferryCardValue / 2)
            : total === this.cost;
        let valid = validCount && (isFerry
            ? (this.distributionCards[0]?.length ?? 0) >= this.claimingRoute.route.ferryWaves - ferryCardValue
            : this.getSelectedCardCount(true) >= this.claimingRoute.route.locomotives);
        if (this.claimingRoute.route.canPayWithAnySetOfCards && this.distributionCards[99]) {
            if (this.distributionCards[99].length % this.claimingRoute.route.canPayWithAnySetOfCards !== 0) {
                valid = false;
            }
        }
        document.getElementById('confirmDistribution-btn').disabled = !valid;
        const useMax0 = document.getElementById(`use-maximum-0-btn`);
        const useMaxColor = document.getElementById(`use-maximum-${this.claimingRoute.color}-btn`);
        if (useMax0) {
            useMax0.disabled = selectedCardCount >= this.cost;
        }
        if (useMaxColor) {
            useMaxColor.disabled = selectedCardCount >= this.cost;
        }
    }
    onDistributionCardClick(cardId, type) {
        const element = document.getElementById(`distribution-${cardId}`);
        if (this.distributionCards[type].includes(cardId)) {
            element.classList.remove('selected');
            this.distributionCards[type] = this.distributionCards[type].filter(id => id != cardId);
        }
        else {
            const setSize = this.claimingRoute.route.canPayFerriesWithAnySetOfCards;
            const full = setSize > 0
                ? this.distributionCards.flat().length >= this.cost + this.claimingRoute.route.locomotives * (setSize - 1)
                : this.getSelectedCardCount() >= this.cost;
            if (full) {
                return;
            }
            element.classList.add('selected');
            this.distributionCards[type].push(cardId);
        }
        this.updateSelection();
    }
    onFerryCardClick(index) {
        const element = document.getElementById(`distribution-ferry-${index}`);
        if (this.selectedFerryCards.includes(index)) {
            this.selectedFerryCards = this.selectedFerryCards.filter(selectedIndex => selectedIndex !== index);
            element.classList.remove('selected');
        }
        else {
            if (this.selectedFerryCards.length >= this.maximumUsefulFerryCards()) {
                return;
            }
            this.selectedFerryCards.push(index);
            element.classList.add('selected');
        }
        this.updateSelection();
    }
    useMaximum(color) {
        const selectedCardIds = this.distributionCards.flat();
        const cardsToSelect = this.trainCarsHand.filter(card => card.type == color && !selectedCardIds.includes(card.id)).slice(0, this.cost - selectedCardIds.length);
        cardsToSelect.forEach(card => {
            const element = document.getElementById(`distribution-${card.id}`);
            element.classList.add('selected');
            this.distributionCards[color].push(card.id);
            selectedCardIds.push(card.id);
        });
        const otherColor = color > 0 ? 0 : this.claimingRoute.color;
        const otherCardsToSelect = this.trainCarsHand.filter(card => card.type == otherColor && !selectedCardIds.includes(card.id)).slice(0, this.cost - selectedCardIds.length);
        otherCardsToSelect.forEach(card => {
            const element = document.getElementById(`distribution-${card.id}`);
            element.classList.add('selected');
            this.distributionCards[otherColor].push(card.id);
        });
        this.updateSelection();
    }
}

const LOCOMOTIVE_TUNNEL = 0b01;
const LOCOMOTIVE_FERRY = 0b10;
/**
 * The state handles multiple "sub-states" in case of route selection, in this order :
 * - ask double route
 * - ask color
 * - ask number of locomotives to use
 * - ask confirmation
 */
class ChooseActionState {
    constructor(game, bga) {
        this.claimingRoute = null;
        this.cityToConfirm = null;
        this.isTouch = window.matchMedia('(hover: none)').matches;
        this.onTechnologyCardClick = (event) => {
            const card = event.target.closest('#player-zone-table .technology-card.selectable');
            if (!card) {
                return;
            }
            const type = Number(card.dataset.type);
            const cost = this.args.technologyCardCosts[type];
            const setSize = this.game.gamedatas.players[this.game.getPlayerId()].mapSpecificData.technologyCards?.includes(6) ? 3 : 4;
            const paymentRoute = { color: 0, locomotives: 0, ferryWaves: 0, canPayWithAnySetOfCards: setSize };
            const title = _('Buy ${technology} for ${number} Locomotives')
                .replace('${technology}', card.dataset.name)
                .replace('${number}', String(cost));
            new DistributionPopin(this.args._private.trainCarsHand, { route: paymentRoute, color: 0, distribution: null }, cost, true)
                .show(title)
                .then(distribution => {
                if (distribution) {
                    this.bga.actions.performAction('actBuyTechnologyCard', { type, distribution: distribution.cardIds });
                }
            });
        };
        this.game = game;
        this.bga = bga;
    }
    /**
     * Show selectable routes, and make train car draggable.
     */
    onEnteringState(args, isCurrentPlayerActive) {
        this.args = args;
        this.game.trainCarSelection.setSelectableTopDeck(isCurrentPlayerActive && args.maxHiddenCardsPick > 0, args.maxHiddenCardsPick);
        const usingCharacter4 = args.legendaryCharacter === 4 && typeof args.legendaryCharacterState === 'string' && args.legendaryCharacterState.startsWith('using:');
        if (usingCharacter4 || args.rightOfWayPending || args.thermocompressorRemaining) {
            this.game.trainCarSelection.setSelectableVisibleCards([]);
        }
        else {
            this.game.trainCarSelection.removeSelectableVisibleCards();
        }
        this.game.map.setSelectableRoutes(isCurrentPlayerActive, args.possibleRouteIds.map(routeId => this.game.getMap().routes[routeId]));
        this.game.map.setSelectableStations(isCurrentPlayerActive, args.possibleStationIds);
        this.game.playerTable?.setDraggable(isCurrentPlayerActive);
        this.game.playerTable?.setSelectable(isCurrentPlayerActive);
        if (this.game.getMap().useTechnologyCards) {
            const tableZone = this.game.getPlayerZoneContentElement('table');
            tableZone.querySelectorAll('.technology-card').forEach(card => {
                const selectable = isCurrentPlayerActive && (args.buyableTechnologyCards ?? []).includes(Number(card.dataset.type));
                card.classList.toggle('selectable', selectable);
                card.classList.toggle('disabled', isCurrentPlayerActive && !selectable);
            });
            if (isCurrentPlayerActive) {
                tableZone.addEventListener('click', this.onTechnologyCardClick);
            }
        }
        if (isCurrentPlayerActive) {
            if (args.maxDestinationsPick) {
                document.getElementById('destination-deck-hidden-pile').classList.add('selectable');
            }
        }
        this.setActionBarChooseAction(isCurrentPlayerActive);
    }
    onLeavingState(args, isCurrentPlayerActive) {
        this.game.map.setHoveredRoute(null);
        this.game.map.setHoveredCity(null);
        this.game.map.setSelectableRoutes(false, []);
        this.game.map.setSelectableStations(false, []);
        this.game.playerTable?.setDraggable(false);
        this.game.playerTable?.setSelectable(false);
        this.game.playerTable?.setSelectableTrainCarColors(null);
        this.game.trainCarSelection.removeSelectableVisibleCards();
        if (this.game.getMap().useTechnologyCards) {
            const tableZone = this.game.getPlayerZoneContentElement('table');
            tableZone.removeEventListener('click', this.onTechnologyCardClick);
            tableZone.querySelectorAll('.technology-card').forEach(card => card.classList.remove('selectable', 'disabled'));
        }
        document.getElementById('destination-deck-hidden-pile').classList.remove('selectable');
        Array.from(document.getElementsByClassName('train-car-group hide')).forEach(group => group.classList.remove('hide'));
    }
    /**
     * Sets the action bar (title and buttons) for Choose action.
     */
    setActionBarChooseAction(isCurrentPlayerActive) {
        if (this.args.rightOfWayPending) {
            this.bga.statusBar.setTitle(isCurrentPlayerActive ? _('${you} must claim an occupied route with Right of Way') : _('${actplayer} must claim an occupied route with Right of Way'), this.args);
            if (isCurrentPlayerActive) {
                this.bga.statusBar.removeActionButtons();
            }
            return;
        }
        if (this.args.thermocompressorRemaining) {
            this.bga.statusBar.setTitle(isCurrentPlayerActive
                ? _('${you} must claim ${number} route(s) with Thermocompressor')
                : _('${actplayer} must claim ${number} route(s) with Thermocompressor'), { ...this.args, number: this.args.thermocompressorRemaining });
            if (isCurrentPlayerActive) {
                this.bga.statusBar.removeActionButtons();
            }
            return;
        }
        if (this.args.legendaryCharacter === 4 && typeof this.args.legendaryCharacterState === 'string' && this.args.legendaryCharacterState.startsWith('using:')) {
            this.bga.statusBar.setTitle(isCurrentPlayerActive ? _('You may claim more routes') : _('${actplayer} may claim more routes'), this.args);
        }
        else if (this.args.canBuildStation) {
            if (!this.args.canTakeTrainCarCards) {
                this.bga.statusBar.setTitle(isCurrentPlayerActive ?
                    _('${you} must claim a route, build a station or draw destination tickets') :
                    _('${actplayer} must claim a route, build a station or draw destination tickets'), this.args);
            }
            else {
                this.bga.statusBar.setTitle(isCurrentPlayerActive ?
                    _('${you} must draw train car cards, claim a route, build a station or draw destination tickets') :
                    _('${actplayer} must draw train car cards, claim a route, build a station or draw destination tickets'), this.args);
            }
        }
        else {
            if (!this.args.canTakeTrainCarCards) {
                this.bga.statusBar.setTitle(isCurrentPlayerActive ?
                    _('${you} must claim a route or draw destination tickets') :
                    _('${actplayer} must claim a route or draw destination tickets'), this.args);
            }
            else {
                this.bga.statusBar.setTitle(isCurrentPlayerActive ?
                    _('${you} must draw train car cards, claim a route or draw destination tickets') :
                    _('${actplayer} must draw train car cards, claim a route or draw destination tickets'), this.args);
            }
        }
        if (isCurrentPlayerActive) {
            this.bga.statusBar.removeActionButtons();
            this.bga.statusBar.addActionButton(dojo.string.substitute(_("Draw ${number} destination tickets"), { number: this.args.maxDestinationsPick }), () => this.game.drawDestinations(), { color: 'alert', disabled: !this.args.maxDestinationsPick });
            if (this.game.getMap().ferryCards) {
                this.bga.statusBar.addActionButton(_("Draw 1 Ferry card").replace('${number}', `${this.args.ferryCardsCount}`), () => this.bga.actions.performAction('actDrawFerryCard'), { disabled: !this.args.canDrawFerryCard });
            }
            if (this.args.canPass) {
                // Pass (only in case of no possible action)
                this.bga.statusBar.addActionButton(_("Pass"), () => this.bga.actions.performAction('actPass'));
            }
            // character 2 is a passive one used at the end of the game
            if (this.args.legendaryCharacter === 3 && !this.args.legendaryCharacterState) {
                (this.args._private?.legendaryCharacter3Colors ?? []).forEach(color => {
                    const colorIcon = `<div class="train-car-color icon" data-color="${color}"></div> ${getColor(color, 'train-car')}`;
                    const locomotiveIcon = `<div class="train-car-color icon" data-color="0"></div> ${getColor(0, 'train-car')}`;
                    this.bga.statusBar.addActionButton(_('Use 2 ${color} as ${locomotive}').replace('${color}', colorIcon).replace('${locomotive}', locomotiveIcon), () => this.bga.actions.performAction('actUseLegendaryCharacter', { color }));
                });
            }
            else if (this.args.legendaryCharacter && this.args.legendaryCharacter !== 2 && this.args.legendaryCharacter !== 4) {
                if (!this.args.legendaryCharacterState) {
                    this.bga.statusBar.addActionButton(_("Use ${character_name} special rule").replace('${character_name}', this.game.legendaryCharacterManager.getCharacterName(this.args.legendaryCharacter)), () => this.bga.actions.performAction('actUseLegendaryCharacter'));
                }
                else if (this.args.legendaryCharacterState === 'using' || (this.args.legendaryCharacter === 3 && typeof this.args.legendaryCharacterState === 'string' && this.args.legendaryCharacterState.startsWith('using:'))) {
                    this.bga.statusBar.addActionButton(_("Cancel ${character_name} special rule").replace('${character_name}', this.game.legendaryCharacterManager.getCharacterName(this.args.legendaryCharacter)), () => this.bga.actions.performAction('actCancelLegendaryCharacter'), { color: 'secondary' });
                }
            }
        }
    }
    setActionBarAskDoubleRoad(clickedRoute, otherRoutes) {
        const question = otherRoutes.length > 1 ? _("Which part of the triple route do you want to claim?") : _("Which part of the double route do you want to claim?");
        this.bga.statusBar.setTitle(question);
        this.bga.statusBar.removeActionButtons();
        [clickedRoute, ...otherRoutes].forEach(route => {
            const mountainCost = route.mountain > 0 ? ` (${_("${number} mountain X").replace('${number}', `${route.mountain}`)})` : '';
            this.bga.statusBar.addActionButton(`<div class="train-car-color icon" data-color="${route.color}"></div> ${getColor(route.color, 'route')}${mountainCost}`, () => this.clickedRouteDoubleRouteConfirmed(route));
        });
        this.bga.statusBar.addActionButton(_("Cancel"), () => this.cancelRouteClaim(), { color: 'secondary' });
    }
    /**
     * Ask confirmation for claimed route.
     */
    clickedRouteColorChosen(route, color) {
        const selectedColor = this.game.playerTable.getSelectedColor();
        const routeColor = this.getConsideredRouteColor(route);
        if (routeColor !== 0 && selectedColor !== null && selectedColor !== 0 && routeColor !== selectedColor) {
            const otherRoute = this.game.getOtherDoubleRoutes(route).find(otherRoute => this.getConsideredRouteColor(otherRoute) === selectedColor
                && this.canClaimRoute(otherRoute, selectedColor));
            if (otherRoute) {
                this.clickedRouteColorChosen(otherRoute, selectedColor);
            }
            return;
        }
        this.claimingRoute = { route, color, distribution: null };
        this.clickedRouteDistributionChosen();
    }
    clickedRouteDistributionChosen() {
        if (this.confirmRouteClaimActive()) {
            this.game.map.setHoveredRoute(this.claimingRoute.route, true);
            this.setActionBarConfirmRouteClaim();
        }
        else {
            this.claimRoute();
        }
    }
    /**
     * Sets the action bar (title and buttons) for the color station.
     */
    setActionBarChooseColorStation(city, possibleColors) {
        const confirmationQuestion = _("Choose color for the station on ${city}")
            .replace('${city}', city.name);
        this.bga.statusBar.setTitle(confirmationQuestion);
        this.bga.statusBar.removeActionButtons();
        possibleColors.forEach(color => {
            const label = dojo.string.substitute(_("Use ${color}"), {
                'color': `<div class="train-car-color icon" data-color="${color}"></div> ${getColor(color, 'train-car')}`
            });
            this.bga.statusBar.addActionButton(label, () => this.clickedCityColorChosen(city, color));
        });
        this.bga.statusBar.addActionButton(_("Cancel"), () => this.cancelRouteClaim(), { color: 'secondary' });
    }
    /**
     * Sets the action bar (title and buttons) for Confirm city claim.
     */
    setActionBarConfirmStation(city, color) {
        const chooseActionArgs = this.game.gamedatas.gamestate.args;
        const colors = chooseActionArgs.costForStation[color].map(cardColor => `<div class="train-car-color icon" data-color="${cardColor}"></div>`);
        const confirmationQuestion = _("Confirm station on ${city_name} with ${colors} ?")
            .replace('${city_name}', this.game.getCityName(city.id))
            .replace('${colors}', `<div class="color-cards">${colors.join('')}</div>`);
        this.bga.statusBar.setTitle(confirmationQuestion);
        this.bga.statusBar.removeActionButtons();
        this.bga.statusBar.addActionButton(_("Confirm station"), () => this.confirmStation(), { autoclick: this.bga.userPreferences.get(207) != 2 });
        this.bga.statusBar.addActionButton(_("Cancel"), () => this.cancelStation(), { color: 'secondary' });
    }
    /**
     * Ask confirmation for claimed city.
     */
    clickedCityColorChosen(city, color) {
        this.cityToConfirm = { city, color };
        this.game.map.setHoveredCity(city, true);
        this.setActionBarConfirmStation(city, color);
    }
    /**
     * Player cancels claimed route.
     */
    cancelRouteClaim() {
        this.setActionBarChooseAction(this.bga.players.isCurrentPlayerActive());
        this.game.map.setHoveredRoute(null);
        this.game.playerTable?.setSelectableTrainCarColors(null);
        this.claimingRoute = null;
        document.querySelectorAll(`[id^="claimRouteWithColor_button"]`).forEach(button => button.parentElement?.removeChild(button));
    }
    /**
     * Player cancels claimed city.
     */
    cancelStation() {
        this.setActionBarChooseAction(true);
        this.game.map.setHoveredCity(null);
        this.game.playerTable?.setSelectableTrainCarColors(null);
        this.cityToConfirm = null;
        document.querySelectorAll(`[id^="claimCityWithColor_button"]`).forEach(button => button.parentElement?.removeChild(button));
    }
    /**
     * Player confirms claimed route.
     */
    confirmRouteClaim() {
        this.game.map.setHoveredRoute(null);
        this.claimRoute();
    }
    /**
     * Player confirms claimed city.
     */
    confirmStation() {
        this.game.map.setHoveredCity(null);
        this.buildStation(this.cityToConfirm.city.id, this.cityToConfirm.color);
    }
    /**
     * Handle route click.
     */
    clickedRoute(route) {
        if (!this.bga.players.isCurrentPlayerActive() || this.bga.states.getCurrentMainStateName() !== 'chooseAction') {
            return;
        }
        const routeColor = this.getConsideredRouteColor(route);
        const otherRoutes = this.game.getOtherDoubleRoutes(route).filter(otherRoute => this.canClaimRoute(otherRoute, 0));
        const doubleRoutesHaveDifferentMountains = otherRoutes.some(otherRoute => otherRoute.mountain !== route.mountain);
        const hasOtherRouteColor = otherRoutes.some(otherRoute => this.getConsideredRouteColor(otherRoute) !== routeColor);
        let askDoubleRoute = otherRoutes.length > 0
            && this.canClaimRoute(route, 0)
            && (doubleRoutesHaveDifferentMountains || (this.askDoubleRouteActive() && hasOtherRouteColor));
        if (askDoubleRoute && !doubleRoutesHaveDifferentMountains) {
            const selectedColor = this.game.playerTable.getSelectedColor();
            if (selectedColor) {
                askDoubleRoute = false;
            }
        }
        if (askDoubleRoute) {
            this.setActionBarAskDoubleRoad(route, otherRoutes);
            return;
        }
        if (!this.canClaimRoute(route, 0)) {
            return;
        }
        this.clickedRouteDoubleRouteConfirmed(route);
    }
    /**
     * Check if a route can be claimed with dragged cards.
     */
    canClaimCity(city, cardsColor) {
        return this.args.possibleStationIds?.includes(city.id) ?? false;
    }
    /**
     * Handle city click.
     */
    clickedCity(city) {
        if (!this.bga.players.isCurrentPlayerActive()) {
            return;
        }
        if (!this.canClaimCity(city, 0)) {
            return;
        }
        this.game.map.setHoveredCity(null);
        document.querySelectorAll(`[id^="claimRouteWithColor_button"]`).forEach(button => button.parentElement.removeChild(button));
        const selectedColor = this.game.playerTable.getSelectedColor();
        if (selectedColor !== null) {
            this.clickedCityColorChosen(city, selectedColor);
        }
        else {
            const possibleColors = [];
            const costForStation = this.args.costForStation;
            if (costForStation) {
                for (let i = 0; i <= 8; i++) {
                    if (costForStation[i]) {
                        possibleColors.push(i);
                    }
                }
            }
            if (possibleColors.length == 1) {
                this.clickedCityColorChosen(city, possibleColors[0]);
            }
            else if (possibleColors.length > 1) {
                this.setActionBarChooseColorStation(city, possibleColors);
                this.game.playerTable.setSelectableTrainCarColorsForStation(city, possibleColors);
            }
        }
    }
    showDistributionPopin(route) {
        const locomotiveRestriction = this.game.getMap().locomotiveUsageRestriction;
        const canUseLocomotives = locomotiveRestriction === 0
            || ((locomotiveRestriction & LOCOMOTIVE_TUNNEL) !== 0 && route.tunnel)
            || ((locomotiveRestriction & LOCOMOTIVE_FERRY) !== 0 && route.locomotives > 0);
        return route.ferryWaves > 0 || route.canPayWithAnySetOfCards > 0 || route.canPayFerriesWithAnySetOfCards > 0 || this.game.getMap().useTechnologyCards || (locomotiveRestriction && canUseLocomotives);
    }
    getRouteCardCost(route) {
        const ownedTechnologies = this.game.gamedatas.players[this.game.getPlayerId()]?.mapSpecificData.technologyCards ?? [];
        return this.game.getMap().useTechnologyCards && ownedTechnologies.includes(15)
            ? Math.max(1, route.locomotives, route.spaces.length - 1)
            : route.spaces.length;
    }
    clickedRouteDoubleRouteConfirmed(route) {
        document.querySelectorAll(`[id^="claimRouteWithColor_button"]`).forEach(button => button.parentElement.removeChild(button));
        const showDistributionPopin = this.showDistributionPopin(route);
        const routeColor = this.getConsideredRouteColor(route);
        const selectedColor = this.game.playerTable.getSelectedColor();
        if (route.ferryWaves > 0 && selectedColor !== null) {
            this.showCustomDistributionPopin(route, selectedColor);
            return;
        }
        if ((routeColor === 0 || route.tunnel || showDistributionPopin) && selectedColor === null) {
            const possibleColors = [];
            const costForRoute = this.args.costForRoute[route.id];
            if (costForRoute) {
                for (let i = 0; i <= 8; i++) {
                    if (costForRoute[i]) {
                        possibleColors.push(i);
                    }
                }
            }
            // do not filter for tunnel, or if locomotive is the only possibility
            const possibleColorsWithoutLocomotives = route.tunnel || possibleColors.length <= 1 ?
                possibleColors :
                possibleColors.filter(color => color != 0);
            if (showDistributionPopin || possibleColorsWithoutLocomotives.length > 1) {
                this.setActionBarChooseColor(route, possibleColorsWithoutLocomotives, showDistributionPopin);
                this.game.playerTable.setSelectableTrainCarColors(route, possibleColorsWithoutLocomotives);
                return;
            }
            else {
                this.clickedRouteColorChosen(route, possibleColorsWithoutLocomotives[0]);
                return;
            }
        }
        this.clickedRouteColorChosen(route, this.game.playerTable.getSelectedColor() ?? routeColor);
    }
    /**
     * Sets the action bar (title and buttons) for the color route.
     */
    setActionBarChooseColor(route, possibleColors, showDistributionPopin) {
        const confirmationQuestion = _("Choose color for the route from ${from} to ${to}")
            .replace('${from}', this.game.getCityName(route.from))
            .replace('${to}', this.game.getCityName(route.to));
        this.bga.statusBar.setTitle(confirmationQuestion);
        this.bga.statusBar.removeActionButtons();
        possibleColors.forEach(color => {
            if (!route.ferryWaves && this.args.costForRoute[route.id][color].length >= this.getRouteCardCost(route)) {
                const label = dojo.string.substitute(_("Use ${color}"), {
                    'color': `<div class="train-car-color icon" data-color="${color}"></div> ${getColor(color, 'train-car')}`
                });
                this.bga.statusBar.addActionButton(label, () => this.clickedRouteColorChosen(route, color), { id: `claimRouteWithColor_button${color}` });
            }
        });
        if (showDistributionPopin) {
            this.claimingRoute = { route, color: route.color, distribution: null };
            if (route.color) {
                this.bga.statusBar.addActionButton(_("Custom..."), () => this.showCustomDistributionPopin(route, route.color, confirmationQuestion), { id: `claimRouteWithColor_button99`, color: 'secondary', });
            }
            else {
                // gray road, players must choose a color to take the gray route 
                possibleColors.forEach(color => this.bga.statusBar.addActionButton(_("Custom (${color})...").replace('${color}', `<div class="train-car-color icon" data-color="${color}"></div> ${getColor(color, 'train-car')}`), () => this.showCustomDistributionPopin(route, color, confirmationQuestion), { id: `claimRouteWithColor_button99_${color}`, color: 'secondary', }));
            }
        }
        this.bga.statusBar.addActionButton(_("Cancel"), () => this.cancelRouteClaim(), { color: 'secondary' });
    }
    showCustomDistributionPopin(route, color, title) {
        const locomotiveRestriction = this.game.getMap().locomotiveUsageRestriction;
        const canUseLocomotives = locomotiveRestriction === 0
            || ((locomotiveRestriction & LOCOMOTIVE_TUNNEL) !== 0 && route.tunnel)
            || ((locomotiveRestriction & LOCOMOTIVE_FERRY) !== 0 && route.locomotives > 0);
        const popinTitle = title ?? _("Choose color for the route from ${from} to ${to}")
            .replace('${from}', this.game.getCityName(route.from))
            .replace('${to}', this.game.getCityName(route.to));
        const paymentRoute = this.game.getMap().useTechnologyCards
            ? { ...route, canPayWithAnySetOfCards: this.game.gamedatas.players[this.game.getPlayerId()].mapSpecificData.technologyCards?.includes(6) ? 3 : 4 }
            : route;
        this.claimingRoute = { route: paymentRoute, color, distribution: null };
        new DistributionPopin(this.args._private.trainCarsHand, this.claimingRoute, this.getRouteCardCost(route), canUseLocomotives, this.args.ferryCardsCount)
            .show(`${popinTitle} (${getColor(color, 'route')})`)
            .then(distribution => this.onDistributionPopinResult(distribution));
    }
    onDistributionPopinResult(distribution) {
        if (distribution) {
            if (distribution.locomotivesOnly) {
                this.claimingRoute.color = 0;
            }
            this.claimingRoute.distribution = distribution.cardIds;
            this.claimingRoute.ferryCards = distribution.ferryCards;
            if (distribution.auto) {
                this.clickedRouteDistributionChosen();
            }
            else {
                // do not ask for confirmation, the popin is a kind of confirmation
                this.claimRoute();
            }
        }
        else {
            this.cancelRouteClaim();
        }
    }
    /**
     * Sets the action bar (title and buttons) for Confirm route claim.
     */
    setActionBarConfirmRouteClaim() {
        const colors = this.args.costForRoute[this.claimingRoute.route.id][this.claimingRoute.color].map(cardColor => `<div class="train-car-color icon" data-color="${cardColor}"></div>`);
        const confirmationQuestion = _("Confirm ${color} route from ${from} to ${to} with ${colors} ?")
            .replace('${color}', getColor(this.claimingRoute.route.color, 'route'))
            .replace('${from}', this.game.getCityName(this.claimingRoute.route.from))
            .replace('${to}', this.game.getCityName(this.claimingRoute.route.to))
            .replace('${colors}', `<div class="color-cards">${colors.join('')}</div>`);
        this.bga.statusBar.setTitle(confirmationQuestion);
        this.bga.statusBar.removeActionButtons();
        this.bga.statusBar.addActionButton(_("Confirm"), () => this.confirmRouteClaim(), { id: `confirmRouteClaim-button`, autoclick: this.bga.userPreferences.get(207) != 2 });
        this.bga.statusBar.addActionButton(_("Cancel"), () => this.cancelRouteClaim(), { color: 'secondary' });
    }
    /**
     * Claim a route.
     */
    claimRoute() {
        this.bga.actions.performAction('actClaimRoute', {
            routeId: this.claimingRoute.route.id,
            color: this.claimingRoute.color,
            distribution: this.claimingRoute.distribution,
            ferryCards: this.claimingRoute.ferryCards ?? 0,
        });
    }
    /**
     * Claim a city.
     */
    buildStation(cityId, color) {
        this.bga.actions.performAction('actBuildStation', {
            cityId,
            color
        });
    }
    /**
     * Check if a route can be claimed with dragged cards.
     */
    canClaimRoute(route, cardsColor) {
        const routeColor = this.getConsideredRouteColor(route);
        return (routeColor == 0 || cardsColor == 0 || routeColor == cardsColor) && (this.args.possibleRouteIds.includes(route.id));
    }
    getConsideredRouteColor(route) {
        if (this.args.legendaryCharacter === 5 && this.args.legendaryCharacterState === 'using') {
            return 0;
        }
        return route.color;
    }
    /**
     * Check if player should be asked for a route claim confirmation.
     */
    confirmRouteClaimActive() {
        const preferenceValue = this.bga.userPreferences.get(202);
        return preferenceValue === 1 || (preferenceValue === 2 && this.isTouch);
    }
    /**
     * Check if player should be asked for the color he wants when he clicks on a double route.
     */
    askDoubleRouteActive() {
        const preferenceValue = this.bga.userPreferences.get(209);
        return preferenceValue === 1;
    }
}

class ChooseLegendaryCharacterState {
    constructor(game, bga) {
        this.game = game;
        this.bga = bga;
    }
    /**
     * Show selectable characters.
     */
    onEnteringState(args, isCurrentPlayerActive) {
        document.getElementById('legendary-character-selection-popin')?.remove();
        const popin = document.createElement('div');
        popin.id = 'legendary-character-selection-popin';
        document.getElementById('map-and-borders').insertAdjacentElement('beforeend', popin);
        args.remainingCharacters.forEach(character => {
            const id = `legendary-character-card-${character}-selection`;
            const cardHTML = this.game.legendaryCharacterManager.getCardHTML(character, { id });
            popin.insertAdjacentHTML('beforeend', cardHTML);
            const cardElement = document.getElementById(id);
            this.game.setTooltip(id, this.game.legendaryCharacterManager.getTooltipHTML(character));
            cardElement.addEventListener('click', () => this.chooseCharacter(character));
        });
        popin.classList.toggle('selectable', isCurrentPlayerActive);
    }
    onLeavingState(args, isCurrentPlayerActive) {
        document.getElementById('legendary-character-selection-popin')?.remove();
    }
    chooseCharacter(character) {
        this.bga.actions.performAction('actChooseCharacter', { character });
    }
}

class ChooseStartingCityState {
    constructor(game, bga) {
        this.game = game;
        this.bga = bga;
        this.possibleCityIds = [];
        this.active = false;
        this.onCityClick = (event) => {
            const city = event.target.closest('.city');
            if (!city) {
                return;
            }
            // This state owns city selection; do not trigger station payment.
            event.stopPropagation();
            const cityId = Number(city.dataset.cityId);
            if (this.active && this.possibleCityIds.includes(cityId)) {
                this.bga.actions.performAction('actChooseStartingCity', { cityId });
            }
        };
    }
    onEnteringState(args, isCurrentPlayerActive) {
        this.possibleCityIds = args.possibleCityIds;
        this.active = isCurrentPlayerActive;
        this.game.map.setSelectableStations(this.active, this.possibleCityIds);
        const cities = document.getElementById('cities');
        cities.classList.toggle('choosing-starting-city', this.active);
        cities.addEventListener('click', this.onCityClick, true);
    }
    onLeavingState() {
        document.getElementById('cities').removeEventListener('click', this.onCityClick, true);
        document.getElementById('cities').classList.remove('choosing-starting-city');
        this.game.map.setSelectableStations(false, null);
        this.possibleCityIds = [];
        this.active = false;
    }
}

class ConfirmTunnelState {
    constructor(game, bga) {
        this.game = game;
        this.bga = bga;
        this.game = game;
        this.bga = bga;
    }
    onEnteringState(args, isCurrentPlayerActive) {
        const route = this.game.getMap().routes[args.tunnelAttempt.routeId];
        this.game.map.setHoveredRoute(route, true, this.game.gamedatas.players[args.playerId]);
        this.game.trainCarSelection.showTunnelCards(args.tunnelAttempt.tunnelCards);
        if (isCurrentPlayerActive) {
            const confirmLabel = _("Confirm tunnel claim") + (args.canPay ? '' : ` (${_("You don't have enough cards")})`);
            // Claim a tunnel (confirm paying extra cost).
            this.bga.statusBar.addActionButton(confirmLabel, () => {
                if (args.tunnelAttempt.distribution) {
                    const locomotiveRestriction = this.game.getMap().locomotiveUsageRestriction;
                    const canUseLocomotives = locomotiveRestriction === 0
                        || ((locomotiveRestriction & LOCOMOTIVE_TUNNEL) !== 0 && route.tunnel)
                        || ((locomotiveRestriction & LOCOMOTIVE_FERRY) !== 0 && route.locomotives > 0);
                    const confirmationQuestion = _("Cards including extra cost");
                    new DistributionPopin(args._private.trainCarsHand, { route, color: args.tunnelAttempt.color, distribution: args.tunnelAttempt.distribution }, args.tunnelAttempt.distribution.length + args.tunnelAttempt.extraCards, canUseLocomotives).show(confirmationQuestion).then((distribution) => {
                        if (distribution) {
                            this.bga.actions.performAction('actClaimTunnel', { distribution: distribution.cardIds });
                        }
                    });
                }
                else {
                    this.bga.actions.performAction('actClaimTunnel');
                }
            }, { disabled: !args.canPay });
            // Skip a tunnel (deny paying extra cost).
            this.bga.statusBar.addActionButton(_("Skip tunnel claim"), () => this.bga.actions.performAction('actSkipTunnel'), { color: 'secondary' });
        }
    }
    onLeavingState(args, isCurrentPlayerActive) {
        this.game.map.setHoveredRoute(null);
        this.game.trainCarSelection.showTunnelCards([]);
    }
}

class ChooseStockShareState {
    constructor(game, bga) {
        this.game = game;
        this.bga = bga;
        this.onTableClick = (event) => {
            const card = event.target.closest('.stock-shares-card.selectable');
            if (card) {
                this.bga.actions.performAction('actChooseStockShare', { type: Number(card.dataset.type) });
            }
        };
    }
    onEnteringState(args, isCurrentPlayerActive) {
        if (isCurrentPlayerActive) {
            const tableZone = this.game.getPlayerZoneContentElement('table');
            const cards = tableZone.querySelectorAll('.stock-shares-card');
            cards.forEach(card => {
                const selectable = isCurrentPlayerActive && args.stockShares.includes(Number(card.dataset.type));
                card.classList.toggle('selectable', selectable);
                card.classList.toggle('disabled', !selectable);
            });
            tableZone.addEventListener('click', this.onTableClick);
        }
    }
    onLeavingState(args, isCurrentPlayerActive) {
        if (isCurrentPlayerActive) {
            const tableZone = this.game.getPlayerZoneContentElement('table');
            tableZone.removeEventListener('click', this.onTableClick);
            const cards = tableZone.querySelectorAll('.stock-shares-card');
            cards.forEach(card => card.classList.remove('selectable', 'disabled'));
        }
    }
}

class DrawSecondCardState {
    constructor(game, bga) {
        this.game = game;
        this.bga = bga;
        this.game = game;
        this.bga = bga;
    }
    /**
     * Allow to pick a second card (locomotives will be grayed).
     */
    onEnteringState(args, isCurrentPlayerActive) {
        this.game.trainCarSelection.setSelectableTopDeck(isCurrentPlayerActive, args.maxHiddenCardsPick);
        this.game.trainCarSelection.setSelectableVisibleCards(args.availableVisibleCards);
    }
    onLeavingState(args, isCurrentPlayerActive) {
        this.game.trainCarSelection.removeSelectableVisibleCards();
    }
}

class PlaceTrackPieceState {
    constructor(game, bga) {
        this.game = game;
        this.bga = bga;
        this.active = false;
    }
    onEnteringState(args, isCurrentPlayerActive) {
        this.args = args;
        this.active = isCurrentPlayerActive;
        this.game.trainCarSelection.setSelectableTopDeck(false, 0);
        this.game.trainCarSelection.setSelectableVisibleCards([]);
        this.showRoutes();
    }
    showRoutes() {
        this.game.map.setHoveredRoute(null);
        this.game.map.setSelectableRoutes(this.active, this.args.possibleRouteIds.map(id => this.game.getMap().routes[id]));
        if (this.active) {
            this.bga.statusBar.removeActionButtons();
            this.bga.statusBar.setTitle(_('${you} must choose a route to place a Track Piece'));
        }
    }
    clickedRoute(route) {
        if (!this.active || !this.args.possibleRouteIds.includes(route.id)) {
            return;
        }
        this.game.map.setHoveredRoute(route, true, null, false);
        const length = route.spaces.length;
        this.bga.statusBar.removeActionButtons();
        this.bga.statusBar.setTitle(_('Choose a Track Piece colour for ${from} to ${to}')
            .replace('${from}', this.game.getCityName(route.from))
            .replace('${to}', this.game.getCityName(route.to)));
        Object.entries(this.args.remainingTrackPieces).forEach(([color, counts]) => {
            const label = `<div class="train-car-color icon" data-color="${color}"></div> ${getColor(Number(color), 'route')}`;
            this.bga.statusBar.addActionButton(label, () => this.bga.actions.performAction('actPlaceTrackPiece', {
                routeId: route.id,
                color: Number(color),
            }), { disabled: !counts[length] });
        });
        this.bga.statusBar.addActionButton(_('Cancel'), () => this.showRoutes(), { color: 'secondary' });
    }
    onLeavingState() {
        this.active = false;
        this.game.map.setHoveredRoute(null);
        this.game.map.setSelectableRoutes(false, []);
        this.game.trainCarSelection.removeSelectableVisibleCards();
    }
}

class PlaceCityMarkerState {
    constructor(game, bga) {
        this.game = game;
        this.bga = bga;
        this.active = false;
        this.onCityClick = (event) => {
            const city = event.target.closest('.city');
            if (!city) {
                return;
            }
            event.stopPropagation();
            const cityId = Number(city.dataset.cityId);
            if (this.active && this.args.possibleCityIds.includes(cityId)) {
                this.showColors(cityId);
            }
        };
    }
    onEnteringState(args, isCurrentPlayerActive) {
        this.args = args;
        this.active = isCurrentPlayerActive;
        this.game.trainCarSelection.setSelectableTopDeck(false, 0);
        this.game.trainCarSelection.setSelectableVisibleCards([]);
        this.game.map.setSelectableStations(this.active, args.possibleCityIds);
        const cities = document.getElementById('cities');
        cities.classList.toggle('placing-city-marker', this.active);
        cities.addEventListener('click', this.onCityClick, true);
        this.showCities();
    }
    showCities() {
        if (!this.active) {
            return;
        }
        this.bga.statusBar.removeActionButtons();
        this.bga.statusBar.setTitle(_('${you} may place a City Marker'));
        this.addPassButton();
    }
    showColors(cityId) {
        this.bga.statusBar.removeActionButtons();
        this.bga.statusBar.setTitle(_('Choose a card color to place a City Marker in ${city_name}')
            .replace('${city_name}', this.game.getCityName(cityId)));
        Object.entries(this.args.costByColor ?? {}).forEach(([color, cards]) => {
            const icons = cards.map(type => `<div class="train-car-color icon" data-color="${type}"></div>`).join('');
            const label = `${getColor(Number(color), 'train-car')} <span class="color-cards">${icons}</span>`;
            this.bga.statusBar.addActionButton(label, () => this.bga.actions.performAction('actPlaceCityMarker', {
                cityId,
                color: Number(color),
            }));
        });
        this.bga.statusBar.addActionButton(_('Cancel'), () => this.showCities(), { color: 'secondary' });
        this.addPassButton();
    }
    addPassButton() {
        this.bga.statusBar.addActionButton(_('Pass'), () => this.bga.actions.performAction('actPassCityMarker'), { color: 'secondary' });
    }
    onLeavingState() {
        const cities = document.getElementById('cities');
        cities.removeEventListener('click', this.onCityClick, true);
        cities.classList.remove('placing-city-marker');
        this.game.map.setSelectableStations(false, null);
        this.game.trainCarSelection.removeSelectableVisibleCards();
        this.active = false;
    }
}

class MoveAlvinState {
    constructor(game, bga) {
        this.game = game;
        this.bga = bga;
        this.possibleCityIds = [];
        this.active = false;
        this.onCityClick = (event) => {
            const city = event.target.closest('.city');
            if (!city) {
                return;
            }
            event.stopPropagation();
            const cityId = Number(city.dataset.cityId);
            if (this.active && this.possibleCityIds.includes(cityId)) {
                this.bga.actions.performAction('actMoveAlvin', { cityId });
            }
        };
    }
    onEnteringState(args, isCurrentPlayerActive) {
        this.possibleCityIds = args.possibleCityIds;
        this.active = isCurrentPlayerActive;
        this.game.trainCarSelection.setSelectableTopDeck(false, 0);
        this.game.trainCarSelection.setSelectableVisibleCards([]);
        this.game.map.setSelectableStations(this.active, this.possibleCityIds);
        const cities = document.getElementById('cities');
        cities.classList.toggle('moving-alvin', this.active);
        cities.addEventListener('click', this.onCityClick, true);
        if (this.active) {
            this.bga.statusBar.removeActionButtons();
        }
    }
    onLeavingState() {
        const cities = document.getElementById('cities');
        cities.removeEventListener('click', this.onCityClick, true);
        cities.classList.remove('moving-alvin');
        this.game.map.setSelectableStations(false, null);
        this.game.trainCarSelection.removeSelectableVisibleCards();
        this.possibleCityIds = [];
        this.active = false;
    }
}

/**
 * Animation to move a card to a player's counter (the destroy animated card).
 */
function animateCardToCounterAndDestroy(game, cardOrCardId, destinationId) {
    const card = typeof (cardOrCardId) === 'string' ? document.getElementById(cardOrCardId) : cardOrCardId;
    card.classList.add('animated', 'transform-origin-top-left');
    const cardBR = card.getBoundingClientRect();
    const toBR = document.getElementById(destinationId).getBoundingClientRect();
    const zoom = game.getZoom();
    const x = (toBR.x - cardBR.x) / zoom;
    const y = (toBR.y - cardBR.y) / zoom;
    card.style.transform = `translate(${x}px, ${y}px) scale(${0.15 / zoom})`;
    setTimeout(() => card.parentElement?.removeChild(card), 500);
}

/**
 * Selection of new train cars.
 */
class VisibleCardSpot {
    /**
     * Init stocks and gauges.
     */
    constructor(game, spotNumber) {
        this.game = game;
        this.spotNumber = spotNumber;
        this.spotDiv = document.getElementById(`visible-train-cards-stock${this.spotNumber}`);
    }
    /**
     * Set selectable visible cards (locomotive can't be selected if 1 visible card has been picked).
     */
    setSelectableVisibleCards(availableVisibleCards) {
        this.getCardDiv()?.classList.toggle('disabled', !availableVisibleCards.some(card => card.id == this.card?.id));
    }
    /**
     * Reset visible cards state.
     */
    removeSelectableVisibleCards() {
        this.getCardDiv()?.classList.remove('disabled');
    }
    /**
     * Set new visible cards.
     */
    setNewCardOnTable(card, fromDeck) {
        if (this.card) {
            const oldCardDiv = this.getCardDiv();
            if (oldCardDiv?.closest(`#visible-train-cards-stock${this.spotNumber}`)) {
                oldCardDiv.parentElement.removeChild(oldCardDiv);
                this.card = null;
            }
        }
        // make sure there is no card remaining on the spot
        while (this.spotDiv.childElementCount > 0) {
            this.spotDiv.removeChild(this.spotDiv.firstElementChild);
        }
        this.card = card;
        if (card) { // the card 
            this.createCard(card);
            const cardDiv = this.getCardDiv();
            setupTrainCarCardDiv(cardDiv, card.type);
            cardDiv.classList.add('selectable');
            cardDiv.addEventListener('click', () => {
                if (!cardDiv.classList.contains('disabled')) {
                    this.game.onVisibleTrainCarCardClick(this.card.id);
                }
            });
            if (fromDeck) {
                this.addAnimationFrom(cardDiv);
            }
        }
    }
    /**
     * Get card div in the spot.
     */
    getCardDiv() {
        if (!this.card) {
            return null;
        }
        return document.getElementById(`train-car-card-${this.card.id}`);
    }
    /**
     * Create the card in the spot.
     */
    createCard(card) {
        this.spotDiv.insertAdjacentHTML('beforeend', `
            <div id="train-car-card-${card.id}" class="train-car-card" data-color="${this.card.type}"></div>
        `);
    }
    /**
     * Animation when train car cards are picked by another player.
     */
    moveTrainCarCardToPlayerBoard(playerId) {
        this.createCard(this.card);
        const cardDiv = this.getCardDiv();
        if (cardDiv) {
            animateCardToCounterAndDestroy(this.game, cardDiv, `train-car-card-counter-${playerId}-wrapper`);
        }
    }
    /**
     * Get visible card color.
     */
    getVisibleColor() {
        return this.card?.type;
    }
    /**
     * Add an animation to the card (when it is created).
     */
    addAnimationFrom(card) {
        if (!this.game.bga.gameui.bgaAnimationsActive()) {
            return;
        }
        const from = document.getElementById('train-car-deck-hidden-pile');
        const destinationBR = card.getBoundingClientRect();
        const originBR = from.getBoundingClientRect();
        const deltaX = destinationBR.left - originBR.left;
        const deltaY = destinationBR.top - originBR.top;
        card.style.zIndex = '10';
        const zoom = this.game.getZoom();
        card.style.transform = `translate(${-deltaX / zoom}px, ${-deltaY / zoom}px)`;
        setTimeout(() => {
            card.style.transition = `transform 0.5s linear`;
            card.style.transform = null;
        });
        setTimeout(() => {
            card.style.zIndex = null;
            card.style.transition = null;
        }, 500);
    }
}

const DBL_CLICK_TIMEOUT = 300;
/**
 * Level of cards in deck indicator.
 */
class Gauge {
    constructor(containerId, className, max) {
        this.max = max;
        document.getElementById(containerId).insertAdjacentHTML('beforeend', `
        <div id="gauge-${className}" class="gauge ${className}">
            <div class="inner" id="gauge-${className}-level"></div>
        </div>`);
        this.levelDiv = document.getElementById(`gauge-${className}-level`);
    }
    setCount(count) {
        this.levelDiv.style.height = `${100 * count / this.max}%`;
    }
}
/**
 * Selection of new train cars.
 */
class TrainCarSelection {
    /**
     * Init stocks and gauges.
     */
    constructor(game, visibleCards, trainCarDeckCount, destinationDeckCount, trainCarDeckMaxCount, destinationDeckMaxCount) {
        this.game = game;
        this.visibleCardsSpots = [];
        this.dblClickTimeout = null;
        this.maxHiddenCardsPick = 0;
        this.lastTapHandled = 0;
        this.bindTap(document.getElementById('destination-deck-hidden-pile'), () => this.game.drawDestinations());
        this.bindTap(document.getElementById('train-car-deck-hidden-pile1'), event => {
            event.stopPropagation();
            this.onHiddenTrainCarDeckButtonTap(1);
        });
        this.bindTap(document.getElementById('train-car-deck-hidden-pile2'), event => {
            event.stopPropagation();
            this.onHiddenTrainCarDeckButtonTap(2);
        });
        this.bindTap(document.getElementById('train-car-deck-hidden-pile'), () => {
            const hiddenPile = document.getElementById('train-car-deck-hidden-pile');
            if (!hiddenPile.classList.contains('selectable') || hiddenPile.classList.contains('buttonselection')) {
                return;
            }
            if (this.maxHiddenCardsPick < 1) {
                return;
            }
            if (this.maxHiddenCardsPick < 2) {
                this.game.onHiddenTrainCarDeckClick(1);
                return;
            }
            if (this.dblClickTimeout) {
                clearTimeout(this.dblClickTimeout);
                this.dblClickTimeout = null;
                this.game.onHiddenTrainCarDeckClick(2);
            }
            else {
                this.dblClickTimeout = setTimeout(() => {
                    this.game.onHiddenTrainCarDeckClick(1);
                    this.dblClickTimeout = null;
                }, DBL_CLICK_TIMEOUT);
            }
        });
        for (let i = 1; i <= 5; i++) {
            this.visibleCardsSpots[i] = new VisibleCardSpot(game, i);
        }
        this.setNewCardsOnTable(visibleCards, false);
        this.trainCarGauge = new Gauge('train-car-deck-hidden-pile', 'train-car', trainCarDeckMaxCount);
        this.destinationGauge = new Gauge('destination-deck-hidden-pile', 'destination', destinationDeckMaxCount);
        this.setTrainCarCount(trainCarDeckCount);
        this.setDestinationCount(destinationDeckCount);
    }
    /**
     * Set selection of hidden cards deck.
     */
    setSelectableTopDeck(selectable, number = 0) {
        this.maxHiddenCardsPick = selectable ? number : 0;
        document.getElementById('train-car-deck-hidden-pile').classList.toggle('selectable', selectable);
        document.getElementById('train-car-deck-hidden-pile1').classList.toggle('hidden', number < 1);
        document.getElementById('train-car-deck-hidden-pile2').classList.toggle('hidden', number < 2);
    }
    onHiddenTrainCarDeckButtonTap(number) {
        if (!document.getElementById('train-car-deck-hidden-pile').classList.contains('selectable') || this.maxHiddenCardsPick < number) {
            return;
        }
        this.game.onHiddenTrainCarDeckClick(number);
    }
    bindTap(element, handler) {
        if (window.PointerEvent) {
            element.addEventListener('pointerup', event => {
                if (event.pointerType === 'mouse' && event.button !== 0) {
                    return;
                }
                if (event.pointerType !== 'mouse') {
                    event.preventDefault();
                }
                handler(event);
            });
            return;
        }
        else {
            element.addEventListener('touchend', event => {
                event.preventDefault();
                this.lastTapHandled = Date.now();
                handler(event);
            }, { passive: false });
        }
        element.addEventListener('click', event => {
            if (Date.now() - this.lastTapHandled < 500) {
                return;
            }
            handler(event);
        });
    }
    /**
     * Set selectable visible cards (locomotive can't be selected if 1 visible card has been picked).
     */
    setSelectableVisibleCards(availableVisibleCards) {
        for (let i = 1; i <= 5; i++) {
            this.visibleCardsSpots[i].setSelectableVisibleCards(availableVisibleCards);
        }
    }
    /**
     * Reset visible cards state.
     */
    removeSelectableVisibleCards() {
        for (let i = 1; i <= 5; i++) {
            this.visibleCardsSpots[i].removeSelectableVisibleCards();
        }
    }
    /**
     * Set new visible cards.
     */
    setNewCardsOnTable(spotsCards, fromDeck) {
        Object.keys(spotsCards).forEach(spot => {
            const card = spotsCards[spot];
            this.visibleCardsSpots[spot].setNewCardOnTable(card, fromDeck);
        });
    }
    /**
     * Update train car gauge.
     */
    setTrainCarCount(count) {
        this.trainCarGauge.setCount(count);
        document.getElementById(`train-car-deck-level`).dataset.level = `${Math.min(10, Math.ceil(count / 10))}`;
    }
    /**
     * Update destination gauge.
     */
    setDestinationCount(count) {
        this.destinationGauge.setCount(count);
        document.getElementById(`destination-deck-level`).dataset.level = `${Math.min(10, Math.ceil(count / 10))}`;
    }
    /**
     * Make hidden train car cads selection buttons visible (user preference).
     */
    setCardSelectionButtons(visible) {
        document.getElementById('train-car-deck-hidden-pile').classList.toggle('buttonselection', visible);
    }
    /**
     * Get HTML Element represented by "origin" (0 means invisible, 1 to 5 are visible cards).
     */
    getStockElement(origin) {
        return origin === 0 ? document.getElementById('train-car-deck-hidden-pile') : document.getElementById(`visible-train-cards-stock${origin}`);
    }
    /**
     * Animation when train car cards are picked by another player.
     */
    moveTrainCarCardToPlayerBoard(playerId, from, number = 1) {
        if (from > 0) {
            this.visibleCardsSpots[from].moveTrainCarCardToPlayerBoard(playerId);
        }
        else {
            for (let i = 0; i < number; i++) {
                setTimeout(() => {
                    document.getElementById('train-car-deck-hidden-pile').insertAdjacentHTML('beforeend', `
                        <div id="animated-train-car-card-0-${i}" class="animated train-car-card from-hidden-pile"></div>
                    `);
                    animateCardToCounterAndDestroy(this.game, `animated-train-car-card-0-${i}`, `train-car-card-counter-${playerId}-wrapper`);
                }, 200 * i);
            }
        }
    }
    /**
     * Animation when destination cards are picked by another player.
     */
    moveDestinationCardToPlayerBoard(playerId, number) {
        for (let i = 0; i < number; i++) {
            setTimeout(() => {
                document.getElementById('destination-deck-hidden-pile').insertAdjacentHTML('beforeend', `
                <div id="animated-destination-card-${i}" class="animated-destination-card"></div>
                `);
                animateCardToCounterAndDestroy(this.game, `animated-destination-card-${i}`, `destinations-counter-${playerId}-wrapper`);
            }, 200 * i);
        }
    }
    /**
     * List visible cards colors.
     */
    getVisibleColors() {
        return this.visibleCardsSpots.map(stock => stock.getVisibleColor());
    }
    /**
     * Animate the 3 visible locomotives (bump) before they are replaced.
     */
    highlightVisibleLocomotives() {
        this.visibleCardsSpots.filter(stock => stock.getVisibleColor() === 0).forEach(stock => {
            const cardDiv = stock.getCardDiv();
            if (cardDiv) {
                cardDiv.classList.remove('highlight-locomotive');
                cardDiv.classList.add('highlight-locomotive');
            }
        });
    }
    /**
     * Show the 3 cards drawn for the tunnel claim. Clear them if called with empty array.
     */
    showTunnelCards(tunnelCards) {
        if (tunnelCards?.length) {
            document.getElementById('train-car-deck-hidden-pile').insertAdjacentHTML('beforeend', `<div id="tunnel-cards"></div>`);
            tunnelCards.forEach((card, index) => {
                document.getElementById('tunnel-cards').insertAdjacentHTML('beforeend', `<div id="tunnel-card-${index}" class="train-car-card tunnel-card animated" data-color="${card.type}"></div>`);
                const element = document.getElementById(`tunnel-card-${index}`);
                const shift = 75 * (this.game.bga.userPreferences.get(205) == 2 ? -1 : 1);
                setTimeout(() => element.style.transform = `translateY(${105 * (index - 1) + shift}px) scale(0.6)`);
            });
        }
        else {
            this.game.bga.gameui.fadeOutAndDestroy('tunnel-cards');
            //document.getElementById('tunnel-cards')?.remove();
        }
    }
}

const BgaAutofit = await globalThis.importEsmLib('bga-autofit', '1.x');

const ANIMATION_MS = 500;
class Game {
    constructor(bga) {
        this.playerTable = null;
        this.trainCarCounters = [];
        this.stationCounters = [];
        this.cityMarkerCounters = [];
        this.trainCarCardCounters = [];
        this.ferryCardCounters = [];
        this.destinationCardCounters = [];
        this.animations = [];
        this.temporaryHighlightedDestinationTimeout = null;
        this.TOOLTIP_DELAY = document.body.classList.contains('touch-device') ? 1500 : undefined;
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
    setup(gamedatas) {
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
        this.trainCarSelection = new TrainCarSelection(this, gamedatas.visibleTrainCards, gamedatas.trainCarDeckCount, gamedatas.destinationDeckCount, gamedatas.trainCarDeckMaxCount, gamedatas.destinationDeckMaxCount);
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
            this.bga.statusBar.addActionButton('<i class="fa6 fa6-bolt" aria-hidden="true"></i>', () => this.showAutoPickPopin(), {
                id: 'auto-pick-train-car-cards',
                color: 'secondary',
                destination: controls,
                tooltip: _('Auto-pick train car cards'),
            });
            this.updateAutoPickButton();
        }
        this.bga.gameui.onScreenWidthChange = () => this.map.setAutoZoom();
        if (this.gamedatas.map.multilingualPdfRulesUrl || this.gamedatas.map.rulesDifferences) {
            this.bga.statusBar.addActionButton(_('Rules differences between USA and current map'), () => this.createRulesPopin(), { id: 'rules-differences-btn', destination: document.getElementById(`player_boards`) });
        }
        BgaAutofit.init();
        console.log("Ending game setup");
    }
    ///////////////////////////////////////////////////
    //// Game & client states
    updateAutoPickButton() {
        const target = this.gamedatas.players[this.getPlayerId()]?.autoPickTrainCarCards ?? 0;
        const button = document.getElementById('auto-pick-train-car-cards');
        if (button) {
            button.classList.toggle('enabled', target > 0);
            button.dataset.target = target > 0 ? String(target) : '';
        }
        const disableButton = document.getElementById('auto-pick-disable');
        if (disableButton) {
            disableButton.disabled = target === 0;
        }
    }
    showAutoPickPopin() {
        const storageKey = 'TicketToRide-auto-pick';
        let saved = {};
        try {
            saved = JSON.parse(localStorage.getItem(storageKey) ?? '{}') ?? {};
        }
        catch {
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
                const form = document.getElementById('auto-pick-form');
                const save = (value) => {
                    const settings = {
                        stopOnVisibleCard: document.getElementById('auto-pick-stop-on-visible-card').checked,
                        stopOnNewDestinations: document.getElementById('auto-pick-stop-on-new-destinations').checked,
                    };
                    this.bga.actions.performAction('actSetAutoPickTrainCarCards', { value, ...settings }, { checkAction: false })?.then(() => {
                        this.gamedatas.autoPickSettings = settings;
                        try {
                            localStorage.setItem(storageKey, JSON.stringify({ value: value || target || undefined, ...settings }));
                        }
                        catch {
                            // The table settings were saved even if browser storage is unavailable.
                        }
                        dialog.destroy();
                    });
                };
                form.addEventListener('submit', event => {
                    event.preventDefault();
                    if (form.reportValidity()) {
                        save(document.getElementById('auto-pick-target').valueAsNumber);
                    }
                });
                document.getElementById('auto-pick-disable').addEventListener('click', () => save(0));
                document.getElementById('auto-pick-cancel').addEventListener('click', () => dialog.destroy());
            },
        });
    }
    notif_setPlayerCounter(notif) {
        if (notif.args.name === 'autoPickTrainCarCards' && notif.args.playerId == this.getPlayerId() && notif.args.value !== undefined) {
            this.gamedatas.players[this.getPlayerId()].autoPickTrainCarCards = notif.args.value;
            this.updateAutoPickButton();
        }
    }
    notif_setPlayerCounterAll(notif) {
        const player = this.gamedatas.players[this.getPlayerId()];
        if (notif.args.name === 'autoPickTrainCarCards' && player) {
            player.autoPickTrainCarCards = notif.args.value;
            this.updateAutoPickButton();
        }
    }
    // onEnteringState: this method is called each time we are entering into a new game state.
    //                  You can use this method to perform some user interface changes at this moment.
    //
    onEnteringState(stateName, args) {
        console.log('Entering state: ' + stateName, args.args);
        switch (stateName) {
            case 'privateChooseInitialDestinations':
            case 'chooseInitialDestinations':
            case 'chooseAdditionalDestinations':
                if (args?.args) {
                    const chooseDestinationsArgs = args.args;
                    const destinationReferences = chooseDestinationsArgs.destinations || chooseDestinationsArgs._private?.destinations;
                    if (destinationReferences && this.bga.players.isCurrentPlayerActive()) {
                        const destinations = destinationReferences.map(destination => this.getDestinationFromReference(destination, 'pick', this.getPlayerId()));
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
    onEnteringEndScore(fromReload = false) {
        this.bga.gameArea.removeLastTurnBanner();
        this.map.revealStockShares();
        document.getElementById('score').style.display = 'flex';
        this.endScore = new EndScore(this, Object.values(this.gamedatas.players), fromReload, this.gamedatas.bestScore);
    }
    // onLeavingState: this method is called each time we are leaving a game state.
    //                 You can use this method to perform some user interface changes at this moment.
    //
    onLeavingState(stateName) {
        console.log('Leaving state: ' + stateName);
        switch (stateName) {
            case 'privateChooseInitialDestinations':
            case 'chooseInitialDestinations':
            case 'chooseAdditionalDestinations':
                this.destinationSelection.hide();
                this.map.clearDestinationChoiceMarkers();
                break;
            case 'multiChooseInitialDestinations':
                this.destinationSelection.hide();
                Array.from(document.getElementsByClassName('player-turn-order')).forEach(elem => elem.remove());
                break;
        }
    }
    // onUpdateActionButtons: in this method you can manage "action buttons" that are displayed in the
    //                        action status bar (ie: the HTML links in the status bar).
    //
    onUpdateActionButtons(stateName, args) {
        if (this.bga.players.isCurrentPlayerActive()) {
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
    isGlobetrotterBonusActive() {
        return this.gamedatas.isGlobetrotterBonusActive;
    }
    isLongestPathBonusActive() {
        return this.gamedatas.isLongestPathBonusActive;
    }
    getBonusCardDescription(type) {
        switch (type) {
            case 'longest-path':
                return _('The player who has the Longest Continuous Path of routes receives this special bonus card and adds 10 points to his score.');
            case 'globetrotter':
                return _('The player who completed the most Destination tickets receives this special bonus card and adds ${points} points to his score.').replace('${points}', String(this.getMap().pointsForGlobetrotter ?? 15));
            case 'most-connected-cities':
                return _('The player who connected the most cities in one continuous network receives this special bonus card and adds ${points} points to his score.').replace('${points}', String(this.getMap().pointsForMostConnectedCities ?? 10));
        }
    }
    setTooltip(id, html) {
        this.bga.gameui.addTooltipHtml(id, html, this.TOOLTIP_DELAY);
    }
    setTooltipToClass(className, html) {
        this.bga.gameui.addTooltipHtmlToClass(className, html, this.TOOLTIP_DELAY);
    }
    /**
     * Handle user preferences changes.
     */
    onUserPreferenceChanged(prefId, prefValue) {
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
                document.getElementById('train-car-deck').append(document.getElementById(prefValue == 1 ? 'destination-deck-hidden-pile' : 'train-car-deck-hidden-pile'));
                document.getElementById('destination-deck-hidden-pile').classList.toggle('top', prefValue == 2);
                break;
            case 210:
                this.map.setAutoZoom();
                break;
        }
    }
    isColorBlindMode() {
        return this.bga.userPreferences.get(204) === 1;
    }
    getPlayerId() {
        return this.bga.players.getCurrentPlayerId();
    }
    getPlayerScore(playerId) {
        return this.bga.playerPanels.getScoreCounter(playerId)?.getValue() ?? Number(this.gamedatas.players[playerId].score);
    }
    getMaximumDoubleRoutes() {
        return this.gamedatas.map.maximumPlayerForDoubleRoutes[Object.values(this.gamedatas.players).length] ?? 2;
    }
    getMaximumTripleRoutes() {
        return this.gamedatas.map.maximumPlayerForTripleRoutes[Object.values(this.gamedatas.players).length] ?? 3;
    }
    getOtherDoubleRoutes(route) {
        return Object.values(this.gamedatas.map.routes).filter(otherRoute => route.id !== otherRoute.id
            && route.from === otherRoute.from
            && route.to === otherRoute.to
            && (this.gamedatas.map.differentLengthRoutesAreDoubleRoutes || route.spaces.length === otherRoute.spaces.length));
    }
    getMap() {
        return this.gamedatas.map;
    }
    getCityName(id) {
        return this.gamedatas.map.cities[id].name;
    }
    /**
     * Place counters on player panels.
     */
    createPlayerPanels(gamedatas) {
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
            }
            else {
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
    createPlayerZones(tableZoneLabel, includePlayerZones = true) {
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
    getBonusCardsHtml() {
        const activeCards = [];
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
    getPlayerZoneContentElement(id) {
        return document.getElementById(`player-zone-${id}`).querySelector('.player-zone-content');
    }
    /**
     * Update player score.
     */
    setPoints(playerId, points) {
        this.bga.playerPanels.getScoreCounter(playerId).toValue(points);
    }
    /**
     * Highlight active destination.
     */
    setActiveDestination(destination, previousDestination = null) {
        this.map.setActiveDestination(destination, previousDestination);
    }
    /**
     * Highlight destination (on destination mouse over).
     */
    setHighligthedDestination(destination) {
        if (destination === null) {
            this.clearTemporaryHighlightedDestinationTimeout();
        }
        this.map.setHighligthedDestination(destination);
    }
    /**
     * Highlight destination for a short time (on destination click without hover support).
     */
    setTemporaryHighligthedDestination(destination, duration = 1200) {
        this.clearTemporaryHighlightedDestinationTimeout();
        this.map.setHighligthedDestination(destination);
        this.temporaryHighlightedDestinationTimeout = window.setTimeout(() => {
            this.temporaryHighlightedDestinationTimeout = null;
            this.map.setHighligthedDestination(null);
        }, duration);
    }
    clearTemporaryHighlightedDestinationTimeout() {
        if (this.temporaryHighlightedDestinationTimeout !== null) {
            window.clearTimeout(this.temporaryHighlightedDestinationTimeout);
            this.temporaryHighlightedDestinationTimeout = null;
        }
    }
    /**
     * Highlight cities of selected destination.
     */
    setSelectedDestination(destination, visible) {
        this.map.setSelectedDestination(destination, visible);
    }
    /**
     * Highlight cities player must connect for its objectives.
     */
    setDestinationsToConnect(destinations) {
        this.map.setDestinationsToConnect(destinations);
    }
    /**
     * Place player table to the left or the bottom of the map.
     */
    setPlayerTablePosition(left) {
        this.playerTable?.setPosition(left);
    }
    /**
     * Get current zoom.
     */
    getZoom() {
        return this.map.getZoom();
    }
    /**
     * Get current player.
     */
    getCurrentPlayer() {
        return this.gamedatas.players[this.getPlayerId()];
    }
    /**
     * Add an animation to the animation queue, and start it if there is no current animations.
     */
    addAnimation(animation) {
        this.animations.push(animation);
        if (this.animations.length === 1) {
            this.animations[0].animate();
        }
        ;
    }
    /**
     * Start the next animation in animation queue.
     */
    endAnimation(ended) {
        const index = this.animations.indexOf(ended);
        if (index !== -1) {
            this.animations.splice(index, 1);
        }
        if (this.animations.length >= 1) {
            this.animations[0].animate();
        }
        ;
    }
    selectedColorChanged(selectedColor) {
        if (!this.bga.players.isCurrentPlayerActive() || this.gamedatas.gamestate.name !== 'chooseAction') {
            return;
        }
        const args = this.gamedatas.gamestate.args;
        const possibleRoutes = args.possibleRouteIds.map(routeId => this.getMap().routes[routeId]);
        if (selectedColor === null || selectedColor === 0) {
            this.map.setSelectableRoutes(true, possibleRoutes);
        }
        else {
            this.map.setSelectableRoutes(true, possibleRoutes.filter(route => route.color === selectedColor || route.color === 0));
        }
    }
    /**
     * Apply destination selection (initial objectives).
     */
    chooseInitialDestinations() {
        const destinationsIds = this.destinationSelection.getSelectedDestinationsIds();
        this.bga.actions.performAction('actChooseInitialDestinations', {
            destinationsIds: destinationsIds.join(',')
        });
    }
    /**
     * Pick destinations.
     */
    drawDestinations() {
        const args = this.gamedatas.gamestate.args;
        if (this.gamedatas.gamestate.name === 'chooseAction' && args.legendaryCharacter === 4 && typeof args.legendaryCharacterState === 'string' && args.legendaryCharacterState.startsWith('using:')) {
            return;
        }
        const confirmation = this.bga.userPreferences.get(206) !== 2;
        if (confirmation && this.gamedatas.gamestate.args.maxDestinationsPick) {
            this.bga.dialogs.confirmation(_('Are you sure you want to take new destinations?')).then(result => {
                if (result) {
                    this.bga.actions.performAction('actDrawDestinations');
                }
            });
        }
        else {
            this.bga.actions.performAction('actDrawDestinations');
        }
    }
    /**
     * Apply destination selection (additional objectives).
     */
    chooseAdditionalDestinations() {
        const destinationsIds = this.destinationSelection.getSelectedDestinationsIds();
        this.bga.actions.performAction('actChooseAdditionalDestinations', {
            destinationsIds: destinationsIds.join(',')
        });
    }
    /**
     * Pick hidden train car(s).
     */
    onHiddenTrainCarDeckClick(number) {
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
    onVisibleTrainCarCardClick(id) {
        const args = this.gamedatas.gamestate.args;
        if (this.gamedatas.gamestate.name === 'chooseAction' && args.legendaryCharacter === 4 && typeof args.legendaryCharacterState === 'string' && args.legendaryCharacterState.startsWith('using:')) {
            return;
        }
        const action = this.gamedatas.gamestate.name === 'drawSecondCard' ? 'actDrawSecondTableCard' : 'actDrawTableCard';
        this.bga.actions.performAction(action, {
            id
        });
    }
    isFastEndScoring() {
        return this.bga.userPreferences.get(208) == 2;
    }
    getNotificationRoutes(routeIds) {
        return routeIds === null || routeIds === undefined ? null : routeIds.map(routeId => this.getMap().routes[routeId]);
    }
    getDestinationFromReference(reference, location, locationArg) {
        return {
            ...this.getMap().destinations[reference.type][reference.type_arg],
            ...reference,
            location,
            location_arg: locationArg,
        };
    }
    getNotificationDestination(args) {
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
            this.bga.gameui.notifqueue.setSynchronous(notif[0], notif[1]);
        });
        this.bga.gameui.notifqueue.setIgnoreNotificationCheck('trainCarPicked', (notif) => notif.args.playerId == this.getPlayerId() && !notif.args.cards);
    }
    /**
     * Update player score.
     */
    notif_points(notif) {
        this.setPoints(notif.args.playerId, notif.args.points);
        this.endScore?.setPoints(notif.args.playerId, notif.args.points);
    }
    /**
     * Update player destinations.
     */
    notif_destinationsPicked(notif) {
        this.destinationCardCounters[notif.args.playerId].toValue(notif.args.number);
        const destinationReferences = notif.args.destinations;
        if (destinationReferences) {
            const destinations = destinationReferences.map(destination => this.getDestinationFromReference(destination, 'hand', notif.args.playerId));
            this.playerTable.addDestinations(destinations, this.destinationSelection.destinations);
        }
        else {
            this.trainCarSelection.moveDestinationCardToPlayerBoard(notif.args.playerId, notif.args.count);
        }
        this.trainCarSelection.setDestinationCount(notif.args.remainingDestinationsInDeck);
    }
    /**
     * Update player train cars.
     */
    notif_trainCarPicked(notif) {
        this.trainCarCardCounters[notif.args.playerId].incValue(notif.args.number);
        if (notif.args.playerId == this.getPlayerId()) {
            const cards = notif.args.cards;
            this.playerTable.addTrainCars(cards, this.trainCarSelection.getStockElement(notif.args.origin));
        }
        else {
            this.trainCarSelection.moveTrainCarCardToPlayerBoard(notif.args.playerId, notif.args.origin, notif.args.number);
        }
        this.trainCarSelection.setTrainCarCount(notif.args.remainingTrainCarsInDeck);
    }
    notif_ferryCardDrawn(notif) {
        this.ferryCardCounters[notif.args.playerId]?.toValue(notif.args.ferryCardsCount);
    }
    notif_stockShareTaken(notif) {
        this.map.stockShareTaken(notif.args);
    }
    notif_trackPiecePlaced(notif) {
        var _a;
        const { routeId, color, length, remainingCount } = notif.args;
        this.gamedatas.mapSpecificData.remainingTrackPieces[color][length] = remainingCount;
        this.map.setRemainingTrackPieceCount(color, length, remainingCount);
        ((_a = this.gamedatas.mapSpecificData).placedTrackPieces ?? (_a.placedTrackPieces = {}))[routeId] = color;
        this.map.placeTrackPiece(routeId, color);
    }
    notif_technologyCardBought(notif) {
        const { playerId, type, remainingCount, removeCards } = notif.args;
        this.trainCarCardCounters[playerId].incValue(-removeCards.length);
        if (playerId === this.getPlayerId()) {
            this.playerTable.removeCards(removeCards);
        }
        this.map.technologyCardBought(playerId, type, remainingCount);
    }
    notif_technologyCardReturned(notif) {
        this.map.technologyCardReturned(notif.args.playerId, notif.args.type, notif.args.remainingCount);
    }
    notif_technologyCardsExpired(notif) {
        this.map.technologyCardsExpired(notif.args.types);
    }
    /**
     * Update visible cards.
     */
    notif_newCardsOnTable(notif) {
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
    notif_claimedRoute(notif) {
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
    notif_addMountainTrains(notif) {
        const playerId = notif.args.playerId;
        this.trainCarCounters[playerId].toValue(notif.args.remainingTrainCars);
        this.map.setMountainTrains(playerId, notif.args.mountainCars);
    }
    /**
     * Update placed city markers.
     */
    notif_cityMarkerPlaced(notif) {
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
    notif_alvinUpdated(notif) {
        this.gamedatas.mapSpecificData.alvin = notif.args.alvin;
        this.map.setAlvin(notif.args.alvin);
    }
    /** Update built stations. */
    notif_builtStation(notif) {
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
    notif_destinationCompleted(notif) {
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
    notif_freeTunnel(notif) {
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
        }
        else {
            document.querySelectorAll(`[id^="claimRouteWithColor_button"]`).forEach(button => button.parentElement?.removeChild(button));
        }
    }
    /**
     * Show last turn banner.
     */
    notif_lastTurn(animate = true) {
        this.bga.gameArea.addLastTurnBanner(_("This is the final round!"));
    }
    /**
     * Save best score for end score animations.
     */
    notif_bestScore(notif) {
        this.gamedatas.bestScore = notif.args.bestScore;
        this.endScore?.setBestScore(notif.args.bestScore);
    }
    /**
     * Remove destinations discarded by Irene Adler before end scoring.
     */
    notif_discardDestination(notif) {
        const { playerId, destinationId } = notif.args;
        this.destinationCardCounters[playerId].incValue(-1);
        if (playerId === this.bga.players.getCurrentPlayerId()) {
            this.playerTable?.removeDestination(destinationId);
        }
    }
    /**
     * Animate a destination for end score.
     */
    notif_scoreDestination(notif) {
        const playerId = notif.args.playerId;
        const player = this.gamedatas.players[playerId];
        const destination = this.getNotificationDestination(notif.args);
        const destinationRoutes = this.getNotificationRoutes(notif.args.destinationRouteIds);
        this.endScore?.scoreDestination(playerId, destination, destinationRoutes, notif.args.stationCityIds, this.isFastEndScoring());
        if (destinationRoutes) {
            player.completedDestinations.push(destination);
        }
        else {
            player.uncompletedDestinations.push(destination);
            document.getElementById(`destination-card-${destination.id}`)?.classList.add('uncompleted');
        }
        this.endScore?.updateDestinationsTooltip(player);
    }
    /**
     * Add Globetrotter badge for end score.
     */
    notif_globetrotterWinner(notif) {
        this.endScore?.setGlobetrotterWinner(notif.args.playerId, notif.args.length);
    }
    notif_bonusCardWinners(notif) {
        const animate = !this.isFastEndScoring();
        for (const playerId of notif.args.playerIds) {
            this.endScore?.setBonusCardWinner(playerId, notif.args.bonusCardType, animate);
        }
    }
    /**
     * Animate longest path for end score.
     */
    notif_longestPath(notif) {
        this.endScore?.showLongestPath(this.gamedatas.players[notif.args.playerId].color, this.getNotificationRoutes(notif.args.routeIds) ?? [], notif.args.length, this.isFastEndScoring());
    }
    notif_mostConnectedCities(notif) {
        this.endScore?.showMostConnectedCities(this.gamedatas.players[notif.args.playerId].color, this.getNotificationRoutes(notif.args.routeIds) ?? [], notif.args.connectedCities, notif.args.cities, this.isFastEndScoring());
    }
    /**
     * Add Mandala count for end score.
     */
    notif_mandalaCount(notif) {
        this.endScore?.setMandalaCount(notif.args.playerId, notif.args.length);
    }
    /** Show Bullet Train progression for end scoring. */
    notif_bulletTrainBonus(notif) {
        this.endScore?.setBulletTrainCount(notif.args.playerId, notif.args.position);
    }
    /** Show the Regions Bonus during end scoring. */
    notif_regionsBonus(notif) {
        this.endScore?.setRegionsCount(notif.args.playerId, notif.args.regionsCount);
    }
    /**
     * Animate mandala routes for end score.
     */
    notif_scoreDestinationGrandTour(notif) {
        this.endScore?.showMandalaRoutes(this.getNotificationRoutes(notif.args.routeIds) ?? [], notif.args.cityIds, this.isFastEndScoring());
    }
    /**
     * Add longest path badge for end score.
     */
    notif_longestPathWinner(notif) {
        this.endScore?.setLongestPathWinner(notif.args.playerId, notif.args.length);
    }
    notif_mostConnectedCitiesWinner(notif) {
        this.endScore?.setMostConnectedCitiesWinner(notif.args.playerId, notif.args.length);
    }
    /**
     * Animate remaining stations for end score.
     */
    notif_remainingStations(notif) {
        this.endScore?.showRemainingStations(this.gamedatas.players[notif.args.playerId].color, notif.args.remainingStations, this.isFastEndScoring());
    }
    /**
     * Highlight winner for end score.
     */
    notif_highlightWinnerScore(notif) {
        this.endScore?.highlightWinnerScore(notif.args.playerId);
        this.bga.sounds.play(`scoring-end`);
        this.bga.gameui.disableNextMoveSound();
    }
    notif_chooseCharacter(notif) {
        const { playerId, character } = notif.args;
        this.setCharacter(playerId, character);
    }
    notif_useCharacter(notif) {
        const { playerId } = notif.args;
        const elem = document.getElementById(`legendary-character-card-wrapper-${playerId}`)?.querySelector('[data-character]');
        if (elem) {
            elem.dataset.character = '0';
        }
    }
    setCharacter(playerId, character, legendaryCharacterState) {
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
    showCharacterPopin(character) {
        const myDlg = new ebg.popindialog();
        myDlg.create('characterPopin');
        //myDlg.setTitle(this.getScenarioName(scenario));
        myDlg.setContent(this.legendaryCharacterManager.getCardHTML(character, {}));
        myDlg.show();
    }
    bgaFormatText(log, args) {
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
                    const playerIdsByName = new Map();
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
        }
        catch (e) {
            console.error(log, args, "Exception thrown", e.stack);
        }
        return { log, args };
    }
    createRulesPopin() {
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
                            ` /*<button id="show-rulebook" style="width: auto;" class="bgabutton bgabutton_blue">${_('Show rulebook')}</button>*/ + `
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
    closePopin() {
        document.getElementById('popin_showMapRulebook_container').remove();
    }
}

export { Game };
