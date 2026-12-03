import { Game } from "./Game";
import { CROSSHAIR_SIZE } from "./player-table/player-train-cars";
import { EnteringChooseActionArgs } from "./states/ChooseAction";
import { getColor } from "./stock-utils";

const DRAG_AUTO_ZOOM_DELAY = 2000;

const SIDES = ['left', 'right', 'top', 'bottom'];
const CORNERS = ['bottom-left', 'bottom-right', 'top-left', 'top-right'];

const DECK_WIDTH = 250;
const PLAYER_WIDTH = 305;
const PLAYER_HEIGHT = 257; // avg height (4 destination cards)

// Japan's inset cities, keyed by the city also shown on the main map.
const JAPAN_INSET_CITY_IDS: Record<number, number[]> = {
    17: [6, 13, 17, 18, 24, 28, 33], // Kyushu (Kokura)
    43: [3, 5, 10, 15, 25, 37, 39, 40, 43, 46, 48], // Tokyo
};

/** 
 * Manager for in-map zoom.
 */ 
class InMapZoomManager {
    private mapZoomDiv: HTMLDivElement;
    private mapDiv: HTMLDivElement;
    private pos = { dragging: false, top: 0, left: 0, x: 0, y: 0 }; // for map drag (if zoomed)
    private zoomed = false; // indicates if in-map zoom is active

    private hoveredRoute: Route;
    private hoveredCity: City;
    private autoZoomTimeout: number;
    private dragClientX: number;
    private dragClientY: number;

    constructor(map: TicketToRideMap) {        
        this.mapZoomDiv = document.getElementById('map-zoom') as HTMLDivElement;
        this.mapDiv = document.getElementById('map') as HTMLDivElement;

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

    private dragOverMouseMoved(clientX: number, clientY: number) {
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
    private toggleZoom(scrollRatioX: number = null, scrollRatioY: number = null) {
        this.zoomed = !this.zoomed;
        this.mapDiv.style.transform = this.zoomed ? `scale(1.8)` : '';
        dojo.toggleClass('zoom-button', 'zoomed', this.zoomed);
        dojo.toggleClass('map-zoom', 'scrollable', this.zoomed);
        
        this.mapDiv.style.cursor = this.zoomed ? 'grab' : 'default';

        if (this.zoomed) {
            if (scrollRatioX && scrollRatioY) {
                this.mapZoomDiv.scrollLeft = (this.mapZoomDiv.scrollWidth - this.mapZoomDiv.clientWidth) * scrollRatioX;
                this.mapZoomDiv.scrollTop = (this.mapZoomDiv.scrollHeight - this.mapZoomDiv.clientHeight ) * scrollRatioY;
            }
        } else {
            this.mapZoomDiv.scrollTop = 0;
            this.mapZoomDiv.scrollLeft = 0;
        }
    }

    /** 
     * Handle mouse down, to grap map and scroll in it (imitate mobile touch scroll).
     */ 
    private mouseDownHandler(e: MouseEvent) {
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
    private mouseMoveHandler(e: MouseEvent) {
        if (!this.zoomed || !this.pos.dragging) {
            return;
        }

        // How far the mouse has been moved
        const dx = e.clientX - this.pos.x;
        const dy = e.clientY - this.pos.y;

        const factor = 0.1;

        // Scroll the element
        this.mapZoomDiv.scrollTop -= dy*factor;
        this.mapZoomDiv.scrollLeft -= dx*factor;
    }

    /** 
     * Handle mouse up, to grap map and scroll in it (imitate mobile touch scroll).
     */ 
    private mouseUpHandler() {
        if (!this.zoomed || !this.pos.dragging) {
            return;
        }
        
        this.mapDiv.style.cursor = 'grab';
        this.pos.dragging = false;
    }

    setHoveredRoute(route: Route | null) {
        this.hoveredRoute = route;
    }

    setHoveredCity(city: City | null) {
        this.hoveredCity = city;
    }
}

/** 
 * Map creation and in-map zoom handler.
 */ 
export class TtrMap {
    private scale: number;
    private inMapZoomManager: InMapZoomManager;
    private resizedDiv: HTMLDivElement;
    private mapDiv: HTMLDivElement;
    
    private dragOverlay: HTMLDivElement = null;
    private crosshairTarget: HTMLDivElement = null;
    private crosshairHalfSize: number = 0;
    private crosshairShift: number = 0;

    private claimedRoutesIds = [];
    private routeClaimCounts = new Map<number, number>();
    private claimedCitiesIds = [];

    private activeDestinationCityElements = new Set<HTMLElement>();
    private highlightedDestinationCityElements = new Set<HTMLElement>();
    private toConnectCityElements = new Set<HTMLElement>();
    private selectableDestinationCityElementsByDestination = new Map<number, Set<HTMLElement>>();
    private selectedDestinationCityElementsByDestination = new Map<number, Set<HTMLElement>>();

    // map specific
    private mountainCarCounters: Counter[] = [];
    private remainingBulletTrainCarCounters: Counter | null = null;

    private UK_TECHNOLOGIES: string[][] | null = null;

    /** 
     * Place map corner illustration and borders, cities, routes, and bind events.
     */ 
    constructor(
        private game: Game,
        private map: TicketToRideMap,
        private players: TicketToRidePlayer[],
        claimedRoutes: ClaimedRoute[],
        builtStations: BuiltStation[],
        illustration: number,
        private mapSpecificData: MapSpecificData,
    ) {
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

        this.mapDiv = document.getElementById('map') as HTMLDivElement;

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

        this.resizedDiv = document.getElementById('resized') as HTMLDivElement;

        this.inMapZoomManager = new InMapZoomManager(map);

        document.getElementById('map-destination-highlight-shadow').addEventListener('click', () => this.game.setHighligthedDestination(null));

        this.game.setTooltipToClass(`train-car-deck-hidden-pile-tooltip`, `<strong>${_('Train cars deck')}</strong><br><br>
        ${_('Click here to pick one or two hidden train car cards')}`);

        this.game.setTooltip(`destination-deck-hidden-pile`, `<strong>${_('Destinations deck')}</strong><br><br>
        ${_('Click here to take three new destination cards (keep at least one)')}`);

        this.setMapSpecificData();
    }

    private createRouteSpaces(destination: 'route-spaces' | 'map-drag-overlay', shiftX: number = 0, shiftY: number = 0) {
        Object.values(this.map.routes).filter(route => !this.claimedRoutesIds.includes(route.id)).forEach(route => 
            route.spaces.forEach((space, spaceIndex) => {
                let title = `${dojo.string.substitute(_('${from} to ${to}'), {
                    from: this.game.getCityName(route.from),
                    to: this.game.getCityName(route.to),
                })}, ${(route.spaces as any).length} ${getColor(route.color, 'route')}`;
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
                } else {
                    this.setSpaceDragEvents(spaceDiv, route);
                }
            })
        );
    }

    private createCities(withEvents: boolean) {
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
    private routeDragOver(e: DragEvent, route: Route) {
        const cardsColor = Number(this.mapDiv.dataset.dragColor);

        let overRoute = route;
        if (cardsColor > 0 && route.color > 0 && cardsColor != route.color) {
            const otherRoute = this.game.getOtherDoubleRoutes(route).find(otherRoute =>
                otherRoute.color == cardsColor && this.game.chooseActionState.canClaimRoute(otherRoute, cardsColor)
            );
            if (otherRoute && otherRoute.color == cardsColor) {
                overRoute = otherRoute;
            }
        }
        let canClaimRoute = this.game.chooseActionState.canClaimRoute(overRoute, cardsColor);

        this.setHoveredRoute(overRoute, canClaimRoute);
        if (canClaimRoute) {
            e.preventDefault();
        }
    };
    
    /** 
     * Handle dragging train car cards over a city.
     */ 
    private cityDragOver(e: DragEvent, city: City) {
        const cardsColor = Number(this.mapDiv.dataset.dragColor);

        let canClaimCity = this.game.chooseActionState.canClaimCity(city, cardsColor);

        this.setHoveredCity(city, canClaimCity);
        if (canClaimCity) {
            e.preventDefault();
        }
    };
    
    /** 
     * Handle dropping train car cards over a route.
     */ 
    private routeDragDrop(e: DragEvent, route: Route) {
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
            const otherRoute = this.game.getOtherDoubleRoutes(route).find(otherRoute =>
                otherRoute.color == cardsColor && this.game.chooseActionState.canClaimRoute(otherRoute, cardsColor)
            );
            if (otherRoute && otherRoute.color == cardsColor) {
                overRoute = otherRoute;
            }
        }
        
        this.game.chooseActionState.clickedRouteColorChosen(overRoute, cardsColor);
    };
    
    /** 
     * Handle dropping train car cards over a city.
     */ 
    private cityDragDrop(e: DragEvent, city: City) {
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
    private setSpaceClickEvents(spaceDiv: HTMLElement, route: Route) {
        spaceDiv.addEventListener('dragenter', e => this.routeDragOver(e, route));
        spaceDiv.addEventListener('dragover', e => this.routeDragOver(e, route));
        spaceDiv.addEventListener('dragleave', e => this.setHoveredRoute(null));
        spaceDiv.addEventListener('drop', e => this.routeDragDrop(e, route));
        spaceDiv.addEventListener('click', () => {
            if (this.game.gamedatas.gamestate.name === 'PlaceTrackPiece') {
                this.game.placeTrackPieceState.clickedRoute(route);
            } else {
                this.game.chooseActionState.clickedRoute(route);
            }
        });
    }

    /** 
     * Bind drag events to route space.
     */ 
    private setSpaceDragEvents(spaceDiv: HTMLElement, route: Route) {
        spaceDiv.addEventListener('dragenter', e => this.routeDragOver(e, route));
        spaceDiv.addEventListener('dragover', e => this.routeDragOver(e, route));
        spaceDiv.addEventListener('dragleave', e => this.setHoveredRoute(null));
        spaceDiv.addEventListener('drop', e => this.routeDragDrop(e, route));
    }

    /** 
     * Bind click events to vity.
     */ 
    private setCityClickEvents(spaceDiv: HTMLElement, city: City) {
        spaceDiv.addEventListener('click', () => this.game.chooseActionState.clickedCity(city));
    }

    /** 
     * Bind drag events to city.
     */ 
    private setCityDragEvents(cityDiv: HTMLElement, city: City) {
        cityDiv.addEventListener('dragenter', e => this.cityDragOver(e, city));
        cityDiv.addEventListener('dragover', e => this.cityDragOver(e, city));
        cityDiv.addEventListener('dragleave', e => this.setHoveredCity(null));
        cityDiv.addEventListener('drop', e => this.cityDragDrop(e, city));
    }
    
    /** 
     * Highlight selectable route spaces.
     */ 
    public placeTrackPiece(routeId: number, color: number) {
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
        document.querySelectorAll<HTMLElement>(`.route-space[data-route="${routeId}"]`).forEach(space => {
            space.dataset.color = String(color);
            space.title = `${this.game.getCityName(route.from)} - ${this.game.getCityName(route.to)}, ${route.spaces.length} ${getColor(color, 'route')}`;
        });
    }

    public removeTrackPiece(routeId: number) {
        document.getElementById(`track-piece-${routeId}`)?.remove();
        this.map.routes[routeId].color = -1;
        document.querySelectorAll<HTMLElement>(`.route-space[data-route="${routeId}"]`).forEach(space => {
            space.dataset.color = '-1';
        });
    }

    public setSelectableRoutes(selectable: boolean, possibleRoutes: Route[]) {
        dojo.query('.route-space').removeClass('selectable');

        if (selectable) {
            possibleRoutes.forEach(route => this.map.routes[route.id].spaces.forEach((_, index) => 
                document.getElementById(`route-spaces-route${route.id}-space${index}`)?.classList.add('selectable'))
            );
        }
    }
    
    /** 
     * Highlight selectable cities.
     */ 
    public setSelectableStations(selectable: boolean, possibleStationIds: number[] | null) {
        dojo.query('.city').removeClass('selectable');

        if (selectable) {
            this.getCityElements(possibleStationIds ?? []).forEach(city => city.classList.add('selectable'));
        }
    }

    public getCityElements(cityIds: number[]): HTMLElement[] {
        return cityIds.flatMap(cityId => Array.from(this.mapDiv.querySelectorAll<HTMLElement>(`.city[data-city-id="${cityId}"]`)));
    }

    /** 
     * Place train cars on claimed routes.
     * fromPlayerId is for animation (null for no animation)
     */ 
    public setClaimedRoutes(claimedRoutes: ClaimedRoute[], fromPlayerId: number | null, shifted: boolean = false) {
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
                            ${ otherRoutes.length > 1 ? 
                                (_('With ${players} players, at most ${maximum} tracks of a Triple-Route can be used.')
                                    .replace('${players}', String(this.players.length))
                                    .replace('${maximum}', String(this.game.getMaximumTripleRoutes()))) :
                                (_('With ${players} players, at most ${maximum} tracks of a Double-Route can be used.')
                                    .replace('${players}', String(this.players.length))
                                    .replace('${maximum}', String(this.game.getMaximumDoubleRoutes())))
                            }</strong>`);
                        }
                    });
                });
            }
        });
    }

    private animateWagonFromCounter(playerId: number, wagonId: string, toX: number, toY: number) {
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
    public setBuiltStations(builtStations: BuiltStation[], fromPlayerId: number) {
        builtStations?.forEach(builtStation => {
            this.claimedCitiesIds.push(builtStation.cityId);
            const city = this.map.cities[builtStation.cityId];
            const player = this.players.find(player => Number(player.id) == builtStation.playerId);
            this.setStation(city, player, fromPlayerId, false);
        });
    }

    public setPlacedCityMarkers(markers: PlacedCityMarker[]) {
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

    public setAlvin(alvin: MapSpecificData['alvin']) {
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

    private animateStationFromCounter(playerId: number, stationId: string, toX: number, toY: number) {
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
    private setWagon(route: Route, space: RouteSpace, spaceIndex: number, playerId: number, fromPlayerId: number, phantom: boolean, isLowestFromDoubleHorizontalRoute: boolean, shift: { x: number, y: number } = undefined, shiftIndex: number = 0) {
        const player = playerId > 0 ? this.game.bga.players.getPlayerById(playerId) as TicketToRidePlayer : null;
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

        const alreadyPlacedWagons = Array.from(document.querySelectorAll('.wagon')) as HTMLDivElement[];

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
        } else {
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

    private getShift(route: Route, shiftIndex: number) {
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
    private setWagons(route: Route, playerId: number, fromPlayerId: number, phantom: boolean, shiftIndex: number = 0) {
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
        } else {
            route.spaces.forEach((space, spaceIndex) => this.setWagon(route, space, spaceIndex, playerId, fromPlayerId, phantom, isLowestFromDoubleHorizontalRoute, shift, shiftIndex));
        }
    }

    /** 
     * Place station on a city.
     * Phantom is for dragging over a route : station is shown translucent.
     */ 
    private setStation(city: City, player: TicketToRidePlayer, fromPlayerId: number, phantom: boolean) {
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
    private isLowestFromDoubleHorizontalRoute(route: Route) {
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

    private getMapWidth() {
        return this.map.width;
    }
    private getMapHeight() {
        return this.map.height;
    }

    /** 
     * Set map size, depending on available screen size.
     * Player table will be placed left or bottom, depending on window ratio.
     */ 
    public setAutoZoom() {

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
    public getZoom(): number {
        return this.scale;
    }

    /** 
     * Highlight active destination.
     */ 
    public setActiveDestination(destination: Destination | null, previousDestination: Destination = null) {
        if (previousDestination && destination && previousDestination.id === destination.id) {
            return;
        }

        this.replaceCityMarkerSet(this.activeDestinationCityElements, this.getDestinationCityElements(destination), 'selectedDestination');
    }

    /** 
     * Highlight hovered route (when dragging train cars).
     */ 
    public setHoveredRoute(route: Route | null, valid: boolean | null = null, player: TicketToRidePlayer | null = null, showWagons = true) {
        this.inMapZoomManager.setHoveredRoute(route);

        if (route) {

            this.getCityElements([route.from, route.to].filter(city => city > 0)).forEach(cityDiv => {
                cityDiv.dataset.hovered = 'true';
                cityDiv.dataset.valid = valid.toString();
            });

            if (valid && showWagons) {
                const chooseActionArgs = this.game.bga.states.getCurrentMainStateName() === 'chooseAction' ? this.game.gamedatas.gamestate.args as EnteringChooseActionArgs : null;
                const shifted = chooseActionArgs && (chooseActionArgs.rightOfWayPending || (chooseActionArgs.legendaryCharacter === 1 && chooseActionArgs.legendaryCharacterState === 'using'));
                let claimerId = Number((player || this.game.getCurrentPlayer()).id);
                if (route?.bulletTrainSpaceIndex !== null && this.remainingBulletTrainCarCounters.getValue() > 0) {
                    claimerId = -1;
                }
                this.setWagons(route, claimerId, null, true, shifted ? (this.routeClaimCounts.get(route.id) ?? 0) : 0);
            }

        } else {

            const cityIds = Object.values(this.map.routes).flatMap(route => [route.from, route.to]).filter(city => city > 0);
            this.getCityElements(cityIds).forEach(cityDiv => cityDiv.dataset.hovered = 'false');

            // remove phantom wagons
            this.mapDiv.querySelectorAll('.wagon.phantom').forEach(spaceDiv => spaceDiv.parentElement.removeChild(spaceDiv));
        }
    }

    /** 
     * Highlight hovered city (when dragging train cars).
     */ 
    public setHoveredCity(city: City | null, valid: boolean | null = null) {
        this.inMapZoomManager.setHoveredCity(city);

        if (city) {
            if (valid) {
                this.setStation(city, this.game.getCurrentPlayer(), null, true);
            }
        } else {
            // remove phantom stations
            this.mapDiv.querySelectorAll('.station.phantom').forEach(spaceDiv => spaceDiv.parentElement.removeChild(spaceDiv));
        }
    }

    /** 
     * Highlight cities of selectable destination.
     */ 
    public setSelectableDestination(destination: Destination, visible: boolean): void {
        this.setDestinationMarker(this.selectableDestinationCityElementsByDestination, destination, visible, 'selectable');
    }

    /** 
     * Highlight cities of selected destination.
     */ 
    public setSelectedDestination(destination: Destination, visible: boolean): void {
        this.setDestinationMarker(this.selectedDestinationCityElementsByDestination, destination, visible, 'selected');
    }

    /**
     * Clear destination markers used only while choosing new tickets.
     */
    public clearDestinationChoiceMarkers(): void {
        this.clearDestinationMarker(this.selectableDestinationCityElementsByDestination, 'selectable');
        this.clearDestinationMarker(this.selectedDestinationCityElementsByDestination, 'selected');
    }

    /** 
     * Highlight cities player must connect for its objectives.
     */ 
    public setDestinationsToConnect(destinations: Destination[]): void {
        const cities = destinations.flatMap(destination => this.getDestinationCityElements(destination));
        this.replaceCityMarkerSet(this.toConnectCityElements, cities, 'toConnect');
    }

    /** 
     * Highlight destination (on destination mouse over).
     */ 
    public setHighligthedDestination(destination: Destination | null): void {
        const visible = Boolean(destination).toString();
        const shadow = document.getElementById('map-destination-highlight-shadow');
        shadow.dataset.visible = visible;

        const cities = this.getDestinationCityElements(destination);
        if (destination) {
            shadow.dataset.from = ''+destination.from;
            shadow.dataset.to = ''+destination.to;
        }

        this.replaceCityMarkerSet(this.highlightedDestinationCityElements, cities, 'highlight');
    }

    private getDestinationCityIds(destination: Destination | null): number[] {
        if (!destination) {
            return [];
        }

        const to = Array.isArray(destination.to) ? destination.to : [destination.to];
        return Array.from(new Set([destination.from, ...to].filter(cityId => Number(cityId) > 0)));
    }

    private getDestinationCityElements(destination: Destination | null): HTMLElement[] {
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

    private setDestinationMarker(markerMap: Map<number, Set<HTMLElement>>, destination: Destination, visible: boolean, dataKey: keyof DOMStringMap): void {
        if (visible) {
            markerMap.set(destination.id, new Set(this.getDestinationCityElements(destination)));
        } else {
            markerMap.delete(destination.id);
        }

        this.renderCityMarkers(this.getCityElementsFromDestinationMarker(markerMap), dataKey);
    }

    private clearDestinationMarker(markerMap: Map<number, Set<HTMLElement>>, dataKey: keyof DOMStringMap): void {
        markerMap.clear();
        this.renderCityMarkers(new Set(), dataKey);
    }

    private getCityElementsFromDestinationMarker(markerMap: Map<number, Set<HTMLElement>>): Set<HTMLElement> {
        const cityElements = new Set<HTMLElement>();
        markerMap.forEach(markerCityElements => markerCityElements.forEach(cityElement => cityElements.add(cityElement)));
        return cityElements;
    }

    private replaceCityMarkerSet(markerSet: Set<HTMLElement>, cityElements: HTMLElement[], dataKey: keyof DOMStringMap): void {
        markerSet.clear();
        cityElements.forEach(cityElement => markerSet.add(cityElement));

        this.renderCityMarkers(markerSet, dataKey);
    }

    private renderCityMarkers(markerCityElements: Set<HTMLElement>, dataKey: keyof DOMStringMap): void {
        this.getCityElements(Object.keys(this.map.cities).map(Number)).forEach(cityDiv => {
            cityDiv.dataset[dataKey] = markerCityElements.has(cityDiv).toString();
        });
    }

    /** 
     * Create the crosshair target when drag starts over the drag overlay.
     */ 
    private overlayDragEnter(e: DragEvent | MouseEvent) {
        if (!this.crosshairTarget) {
            this.crosshairTarget = document.createElement('div');
            this.crosshairTarget.id = 'map-drag-target';
            this.crosshairTarget.style.left = e.offsetX + 'px';
            this.crosshairTarget.style.top = e.offsetY + 'px';
            this.crosshairTarget.style.width = this.crosshairHalfSize*2 + 'px';
            this.crosshairTarget.style.height = this.crosshairHalfSize*2 + 'px';
            this.crosshairTarget.style.marginLeft = -(this.crosshairHalfSize + this.crosshairShift) + 'px';
            this.crosshairTarget.style.marginTop = -(this.crosshairHalfSize + this.crosshairShift) + 'px';
            this.dragOverlay.appendChild(this.crosshairTarget);
        }
    }

    /** 
     * Move the crosshair target.
     */ 
    private overlayDragMove(e: DragEvent | MouseEvent) {
        if (this.crosshairTarget && (e.target as any).id === this.dragOverlay.id) {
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
    public addDragOverlay() {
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
        let lastEvent: DragEvent = null;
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
    public removeDragOverlay() {
        this.crosshairTarget = null;
        document.getElementById(`map`).removeChild(this.dragOverlay);
        this.dragOverlay = null;
    }

    /** 
     * Set outline for train cars on the map, according to preferences.
     */ 
    public setOutline() {
        const preference = Number(this.game.bga.userPreferences.get(203));
        const outline = preference === 1 || (preference === 2 && this.mapDiv?.getBoundingClientRect().width < 1000);
        this.mapDiv.dataset.bigShadows = outline.toString();
    }
    
    public setMapSpecificData() {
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
                } else {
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

    public setRemainingTrackPieceCount(color: number, length: number, count: number) {
        (this.mapSpecificData.remainingTrackPieces ??= {})[color] ??= {};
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

    public addNorthernLightsBonusCard(zone: HTMLElement, type: number, badge?: {id: string; animate: boolean}) {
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

    private addTechnologyCard(zone: HTMLElement, type: number, count?: number) {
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

    public technologyCardBought(playerId: number, type: number, remainingCount: number) {
        const tableCard = this.game.getPlayerZoneContentElement('table').querySelector<HTMLElement>(`.technology-card[data-type="${type}"]`);
        tableCard?.querySelector<HTMLElement>('.technology-card-count')?.replaceChildren(String(remainingCount));
        const player = this.players.find(player => Number(player.id) === playerId);
        (player.mapSpecificData.technologyCards ??= []).push(type);
        this.addTechnologyCard(this.game.getPlayerZoneContentElement(playerId), type);
    }

    public technologyCardReturned(playerId: number, type: number, remainingCount: number) {
        const tableCard = this.game.getPlayerZoneContentElement('table').querySelector<HTMLElement>(`.technology-card[data-type="${type}"]`);
        tableCard?.querySelector<HTMLElement>('.technology-card-count')?.replaceChildren(String(remainingCount));
        const player = this.players.find(player => Number(player.id) === playerId);
        player.mapSpecificData.technologyCards = (player.mapSpecificData.technologyCards ?? []).filter(cardType => cardType !== type);
        this.game.getPlayerZoneContentElement(playerId).querySelector<HTMLElement>(`.technology-card[data-type="${type}"]`)?.remove();
    }

    public technologyCardsExpired(types: number[]) {
        const tableZone = this.game.getPlayerZoneContentElement('table');
        types.forEach(type => {
            if (this.mapSpecificData.remainingTechnologyCards) {
                this.mapSpecificData.remainingTechnologyCards[type] = 0;
            }
            tableZone.querySelector<HTMLElement>(`.technology-card[data-type="${type}"] .technology-card-count`)?.replaceChildren('0');
        });
    }

    private addStockSharePile(zone: HTMLElement, type: number | null, cards: number[], hiddenCount?: number) {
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

    public revealStockShares() {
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

    public stockShareTaken(args: NotifStockShareTakenArgs) {
        this.mapSpecificData.remainingStockShareCards?.[args.type]?.shift();
        const tableZone = this.game.getPlayerZoneContentElement('table');
        const tablePile = tableZone.querySelector<HTMLElement>(`.stock-shares-pile[data-type="${args.type}"]`);
        if (args.remainingCount === 0) {
            tablePile?.remove();
        } else if (tablePile) {
            tablePile.querySelector<HTMLElement>('.stock-shares-number .red').textContent = String(args.nextCardNumber);
            tablePile.querySelector<HTMLElement>('.stock-shares-count').textContent = String(args.remainingCount);
        }

        if (args.playerId === null) {
            const dummyCards = this.mapSpecificData.stockShareCardsDummy ??= {};
            (dummyCards[args.type] ??= []).push(args.cardNumber);
            return;
        }

        const player = this.players.find(player => Number(player.id) === args.playerId);
        const playerCards = player.mapSpecificData.stockShareCards ??= {};
        const cardsOfType = playerCards[args.type] ??= [];
        cardsOfType.push(args.cardNumber);

        const playerZone = this.game.getPlayerZoneContentElement(args.playerId);
        if (args.playerId === Number(this.game.bga.players.getCurrentPlayerId())) {
            const pile = playerZone.querySelector<HTMLElement>(`.stock-shares-pile[data-type="${args.type}"]`);
            if (pile) {
                pile.querySelector<HTMLElement>('.stock-shares-count').textContent = String(args.ownerTypeCount);
            } else {
                this.addStockSharePile(playerZone, args.type, cardsOfType);
            }
        } else {
            const pile = playerZone.querySelector<HTMLElement>('.stock-shares-pile');
            if (pile) {
                pile.querySelector<HTMLElement>('.stock-shares-count').textContent = String(args.ownerTotalCount);
            } else {
                this.addStockSharePile(playerZone, null, [], args.ownerTotalCount);
            }
        }
    }
    
    public setMountainTrains(playerId: number, number: number) {
        this.mountainCarCounters[playerId].toValue(number);
    }
    
    public setRemainingBulletTrains(number: number) {
        this.remainingBulletTrainCarCounters.toValue(number);
    }

    public setBulletTrainPosition(playerId: number, position: number) {
        let marker = document.getElementById(`bullet-train-position-marker-${playerId}`);
        if (!marker) {
            marker = document.createElement('div');
            marker.id = `bullet-train-position-marker-${playerId}`;
            marker.classList.add('bullet-train-position-marker');
            marker.style.setProperty('--player-color', '#'+this.game.bga.players.getPlayerById(playerId)?.color);
        }
        document.getElementById(`bullet-train-position-${position}`).appendChild(marker);
    }
}
