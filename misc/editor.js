// Colors are numbered from TRACKBED (-1) through GREEN (8) in PHP.
const COLORS = ['TRACKBED', 'GRAY', 'PINK', 'WHITE', 'BLUE', 'YELLOW', 'ORANGE', 'BLACK', 'RED', 'GREEN'];
const SPECIFIC_ROUTE_ARGUMENTS = {
    canPayWithAnySetOfCards: { input: 'route-can-pay-with-any-set-of-cards', defaultValue: null, map: 'nordiccountries' },
    canPayFerriesWithAnySetOfCards: { input: 'route-can-pay-ferries-with-any-set-of-cards', defaultValue: null, map: 'northernlights' },
    mountain: { input: 'route-mountain', defaultValue: 0, map: 'legendaryasia' },
    stockShares: { input: 'route-stock-shares', defaultValue: [], map: 'pennsylvania' },
    bulletTrainSpaceIndex: { input: 'route-bullet-train-space-index', defaultValue: null, checkbox: true, map: 'japan' },
    ferryWaves: { input: 'route-ferry-waves', defaultValue: 0, map: 'italy' },
    drawingBonus: { input: 'route-drawing-bonus', defaultValue: 0, map: 'northernlights' },
    bridgeToll: { input: 'route-bridge-toll', defaultValue: null, map: 'netherlands' },
};
const DIRECTORY_DATABASE_NAME = 'BGA_TTR_EDITOR';
const DIRECTORY_STORE_NAME = 'directoryHandles';
const TTR_ROOT_HANDLE_KEY = 'ttrRoot';

let MAP = localStorage.getItem('BGA_TTR_EDITOR_MAP') ?? 'usa';
let selectedCity = null;
let selectedSpace = null;
let ttrRootHandle = null;
const routesById = new Map();

COLORS.forEach((color, index) => {
    addOptionToSelect(index - 1, color, 'route-color');
    addOptionToSelect(index - 1, color, 'new-route-color');
});

async function getFileContent(dirHandle, fileName) {
    const fileHandle = await dirHandle.getFileHandle(fileName);
    const file = await fileHandle.getFile();
    const text = await file.text();
    return text;
}

function openDirectoryDatabase() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DIRECTORY_DATABASE_NAME, 1);
        request.onupgradeneeded = () => request.result.createObjectStore(DIRECTORY_STORE_NAME);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

async function getStoredTtrRootHandle() {
    const database = await openDirectoryDatabase();
    return new Promise((resolve, reject) => {
        const request = database.transaction(DIRECTORY_STORE_NAME).objectStore(DIRECTORY_STORE_NAME).get(TTR_ROOT_HANDLE_KEY);
        request.onsuccess = () => resolve(request.result ?? null);
        request.onerror = () => reject(request.error);
    });
}

async function storeTtrRootHandle(handle) {
    const database = await openDirectoryDatabase();
    return new Promise((resolve, reject) => {
        const transaction = database.transaction(DIRECTORY_STORE_NAME, 'readwrite');
        transaction.objectStore(DIRECTORY_STORE_NAME).put(handle, TTR_ROOT_HANDLE_KEY);
        transaction.oncomplete = resolve;
        transaction.onerror = () => reject(transaction.error);
    });
}

async function getTtrRootHandle() {
    if (ttrRootHandle) {
        const permission = await ttrRootHandle.queryPermission({mode: 'read'});
        if (permission === 'granted' || await ttrRootHandle.requestPermission({mode: 'read'}) === 'granted') {
            return ttrRootHandle;
        }
        throw new DOMException('Permission to read the TTR folder was denied.', 'NotAllowedError');
    }

    ttrRootHandle = await window.showDirectoryPicker({mode: 'read'});
    await storeTtrRootHandle(ttrRootHandle);
    document.getElementById('load-map').textContent = 'Load';
    return ttrRootHandle;
}

async function updateMapCodeOptions(rootHandle) {
    const dataHandle = await rootHandle.getDirectoryHandle('data');
    const mapsHandle = await dataHandle.getDirectoryHandle('maps');
    const mapCodes = [];

    for await (const mapHandle of mapsHandle.values()) {
        if (mapHandle.kind === "directory") {
            mapCodes.push(mapHandle.name);
        }
    }

    const mapCodesList = document.getElementById("map-codes");
    mapCodesList.replaceChildren(...mapCodes.sort().map(mapCode => {
        const option = document.createElement("option");
        option.value = mapCode;
        return option;
    }));
}

getStoredTtrRootHandle().then(async handle => {
    if (handle) {
        ttrRootHandle = handle;
        document.getElementById('load-map').textContent = 'Load';
        try {
            await updateMapCodeOptions(handle);
        } catch (error) {
            console.warn("Unable to list available maps from the stored TTR folder.", error);
        }
    }
});

document.getElementById('map-code').value = MAP;

document.addEventListener('keydown', keydown);

const selectedCityNameInput = document.getElementById('selected-city-name');
selectedCityNameInput.addEventListener('change', () => {
    if (selectedCity) {
        selectedCity.dataset.name = selectedCityNameInput.value;
        selectedCity.innerText = selectedCity.dataset.name;
        updateCitiesExport();
    }
});

const routeInputs = {
    from: document.getElementById('route-from'),
    to: document.getElementById('route-to'),
    color: document.getElementById('route-color'),
    tunnel: document.getElementById('route-tunnel'),
    locomotives: document.getElementById('route-locomotives'),
};
Object.entries(routeInputs).forEach(([name, input]) => {
    input.addEventListener('change', () => {
        if (selectedSpace) {
            const routeId = Number(selectedSpace.dataset.routeId);
            routesById.get(routeId)[name] = input.type === 'checkbox' ? input.checked : Number(input.value);
            updateRouteClasses(routeId);
            updateRoutesExport();
        }
    });
});

const selectedSpaceTopInput = document.getElementById('route-space-top');
selectedSpaceTopInput.addEventListener('change', () => {
    if (selectedSpace) {
        selectedSpace.dataset.top = selectedSpaceTopInput.checked;
        updateRoutesExport();
    }
});

Object.entries(SPECIFIC_ROUTE_ARGUMENTS).forEach(([name, definition]) => {
    const input = document.getElementById(definition.input);
    input.addEventListener('input', () => input.setCustomValidity(''));
    input.addEventListener('change', () => {
        if (!selectedSpace) {
            return;
        }

        const routeId = Number(selectedSpace.dataset.routeId);
        const value = definition.checkbox
            ? (input.checked ? Number(selectedSpace.dataset.spaceIndex) : null)
            : readRouteOption(input, definition.defaultValue);
        if (value !== undefined) {
            routesById.get(routeId)[name] = value;
            updateRouteClasses(routeId);
            updateRoutesExport();
        }
    });

    if (!definition.checkbox) {
        const newInput = document.getElementById(`new-${definition.input}`);
        newInput.addEventListener('input', () => newInput.setCustomValidity(''));
    }
});

function readRouteOption(input, defaultValue) {
    if (input.value.trim() === '' && input.validity.valid) {
        return defaultValue;
    }

    if (Array.isArray(defaultValue)) {
        try {
            const values = JSON.parse(input.value);
            if (Array.isArray(values) && values.every(Number.isInteger)) {
                return values;
            }
        } catch {
            // The input below reports the expected format.
        }
        input.setCustomValidity('Enter a JSON array of integers, such as [2, 5].');
    } else if (input.validity.valid && Number.isInteger(input.valueAsNumber)) {
        return input.valueAsNumber;
    }

    input.reportValidity();
}

function resetEditor() {
    unselectCity();
    unselectSpace();

    const mapDiv = document.getElementById('map');
    mapDiv.style.backgroundImage = '';
    mapDiv.style.width = '';
    mapDiv.style.height = '';

    document.getElementById('cities').replaceChildren();
    clearRoutes();
    ['route-from', 'route-to', 'new-route-from', 'new-route-to'].forEach(selectId => {
        document.getElementById(selectId).replaceChildren();
    });

    document.getElementById('cities-export').value = '';
    document.getElementById('routes-export').value = '';

    document.getElementById('new-city-id').value = '1';
    document.getElementById('new-city-name').value = '';
    document.getElementById('new-route-color').value = '-1';
    document.getElementById('new-route-tunnel').checked = false;
    document.getElementById('new-route-spaces').value = '1';
    document.getElementById('new-route-locomotives').value = '0';
    Object.values(SPECIFIC_ROUTE_ARGUMENTS).forEach(({input, defaultValue, checkbox}) => {
        if (!checkbox) {
            const field = document.getElementById(`new-${input}`);
            field.setCustomValidity('');
            field.value = defaultValue === null ? '' : JSON.stringify(defaultValue);
        }
    });
    document.querySelectorAll('.specific-route-field').forEach(field => {
        field.hidden = SPECIFIC_ROUTE_ARGUMENTS[field.dataset.routeArgument]?.map !== MAP;
    });
}

async function load() {
    const mapCode = (document.getElementById('map-code')).value;
    MAP = mapCode;
    localStorage.setItem('BGA_TTR_EDITOR_MAP', MAP);
    const mapUrl = `../img/${mapCode}/map.webp`;

    // Use the actual map dimensions instead of maintaining a map-name list.
    // This also keeps the editor working for newly added maps and non-standard
    // image sizes.
    const mapImage = new Image();
    await new Promise(resolve => {
        mapImage.onload = resolve;
        mapImage.onerror = resolve;
        mapImage.src = mapUrl;
    });
    const root = await getTtrRootHandle();
    try {
        await updateMapCodeOptions(root);
    } catch (error) {
        console.warn("Unable to list available maps from the TTR folder.", error);
    }
    const dataHandle = await root.getDirectoryHandle('data');
    const mapsDataHandle = await dataHandle.getDirectoryHandle('maps');
    const mapDataHandle = await mapsDataHandle.getDirectoryHandle(mapCode);
    const [citiesJson, routesJson] = await Promise.all([
        getFileContent(mapDataHandle, 'cities.json'),
        getFileContent(mapDataHandle, 'routes.json'),
    ]);

    resetEditor();
    const mapDiv = document.getElementById('map');
    mapDiv.style.backgroundImage = `url('${mapUrl}')`;
    if (mapImage.naturalWidth > 0 && mapImage.naturalHeight > 0) {
        mapDiv.style.width = `${mapImage.naturalWidth}px`;
        mapDiv.style.height = `${mapImage.naturalHeight}px`;
    }
    parseCities(citiesJson);
    parseRoutes(routesJson);

    updateCitiesExport();
    updateRoutesExport();

}

function parseCities(text) {
    const cities = Object.entries(JSON.parse(text));
    // JavaScript enumerates positive integer keys first. Keep virtual cities first in the editor.
    cities.sort(([leftId], [rightId]) => Number(rightId < 0) - Number(leftId < 0));
    cities.forEach(([id, {name, x, y, ...optionalFields}]) => {
        addCity(Number(id), name, x, y, optionalFields);
    });
}

function parseRoutes(text) {
    Object.entries(JSON.parse(text)).forEach(([id, route]) => addRoute(Number(id), route));
}

function addOptionToSelect(id, name, selectId) {
    document.getElementById(selectId).add(new Option(name, id));
}

function addCity(id, name, x, y, optionalFields = {}) {
    const isVirtual = Number(id) < 0;
    const elem = document.createElement('div');
    elem.id = `city-${id}`;
    elem.classList.add('city');
    elem.classList.toggle('virtual-city', isVirtual);
    Object.assign(elem.dataset, {id, name, x, y, optionalFields: JSON.stringify(optionalFields)});
    elem.style.setProperty('--x', `${x}px`);
    elem.style.setProperty('--y', `${y}px`);
    elem.textContent = name;
    elem.addEventListener('click', e => {
        e.preventDefault();
        e.stopImmediatePropagation();
        cityClick(elem);
    });
    document.getElementById('cities').append(elem);

    if (!isVirtual) {
        addOptionToSelect(id, name, 'route-from');
        addOptionToSelect(id, name, 'new-route-from');
        addOptionToSelect(id, name, 'route-to');
        addOptionToSelect(id, name, 'new-route-to');
    }
}

function addRoute(id, {from, to, color, spaces = [], tunnel = false, locomotives = 0, ...options}) {
    routesById.set(id, {from, to, color, tunnel, locomotives, ...options});
    Object.keys(options).forEach(name => {
        document.querySelectorAll(`[data-route-argument="${name}"]`).forEach(field => field.hidden = false);
    });

    const container = document.getElementById('route-spaces');
    spaces.forEach(({x, y, angle, top = false}, index) => {
        const elem = document.createElement('div');
        elem.id = `route-spaces-route${id}-space${index}`;
        elem.classList.add('route-space');
        Object.assign(elem.dataset, {x, y, a: angle, top, routeId: id, spaceIndex: index});
        elem.style.setProperty('--x', `${x}px`);
        elem.style.setProperty('--y', `${y}px`);
        elem.style.setProperty('--a', `${angle}deg`);
        elem.addEventListener('click', event => {
            event.preventDefault();
            event.stopImmediatePropagation();
            spaceClick(elem);
        });
        container.append(elem);
    });
    updateRouteClasses(id);
}

function unselectCity() {
    document.querySelectorAll('.city.selected').forEach(elem => elem.classList.remove('selected'));
    selectedCity = null;
    document.getElementById('selected-city-name').value = '';
}

function unselectSpace() {
    selectedSpace?.classList.remove('selected');
    selectedSpace = null;
    Object.values(routeInputs).forEach(input => {
        if (input.type === 'checkbox') {
            input.checked = false;
        } else {
            input.value = '';
        }
    });
    selectedSpaceTopInput.checked = false;
    Object.values(SPECIFIC_ROUTE_ARGUMENTS).forEach(definition => {
        const input = document.getElementById(definition.input);
        input.setCustomValidity('');
        if (definition.checkbox) {
            input.checked = false;
        } else {
            input.value = '';
        }
    });
    document.querySelectorAll('.selected-other-route').forEach(elem => elem.classList.remove('selected-other-route'));
}

function cityClick(elem) {
    const selected = selectedCity !== elem;
    this.unselectCity();
    this.unselectSpace();
    
    if (selected) {
        selectedCity = elem;
        elem.classList.add('selected');
        document.getElementById('selected-city-name').value = elem.dataset.name;
    }
}

function spaceClick(elem) {
    const selected = selectedSpace !== elem;
    this.unselectCity();
    this.unselectSpace();
    
    if (selected) {
        selectedSpace = elem;
        elem.classList.add('selected');
        const routeId = Number(elem.dataset.routeId);
        const route = routesById.get(routeId);
        Object.entries(routeInputs).forEach(([name, input]) => {
            if (input.type === 'checkbox') {
                input.checked = route[name];
            } else {
                input.value = route[name];
            }
        });
        selectedSpaceTopInput.checked = elem.dataset.top === 'true';
        Object.entries(SPECIFIC_ROUTE_ARGUMENTS).forEach(([name, definition]) => {
            const input = document.getElementById(definition.input);
            const value = route[name] ?? definition.defaultValue;
            if (definition.checkbox) {
                input.checked = value === Number(elem.dataset.spaceIndex);
            } else {
                input.value = value === null ? '' : JSON.stringify(value);
            }
        });

        getSpacesOfRoute(routeId).filter(space => space !== elem).forEach(space => space.classList.add('selected-other-route'));
        document.getElementById(`city-${route.from}`).classList.add('selected');
        document.getElementById(`city-${route.to}`).classList.add('selected');
    }
}

function keydown(e) {
    if (['ArrowUp', 'ArrowLeft', 'ArrowRight', 'ArrowDown'].includes(e.key)) {
        e.preventDefault();
        e.stopPropagation();

        const multiplier = e.ctrlKey ? 100 : (e.shiftKey ? 10 : 1);

        if (e.altKey) { // rotate 
            if (selectedSpace) {
                rotateSelectedSpace(e.key, multiplier);
            }
        } else { // translate
            if (selectedCity) {
                moveSelectedCity(e.key, multiplier);
            }
    
            if (selectedSpace) {
                moveSelectedSpace(e.key, multiplier);
            }
        }
    }
}

function moveElem(elem, key, multiplier) {
    let shiftX = 0;
    let shiftY = 0;
    switch (key) {
        case 'ArrowUp':
            shiftY = -1;
            break;
        case 'ArrowLeft':
            shiftX = -1;
            break;
        case 'ArrowRight':
            shiftX = 1;
            break;
        case 'ArrowDown':
            shiftY = 1;
            break;
    }

    elem.dataset.x = Number(elem.dataset.x) + shiftX * multiplier;
    elem.dataset.y = Number(elem.dataset.y) + shiftY * multiplier;
    elem.style.setProperty('--x', `${elem.dataset.x}px`);
    elem.style.setProperty('--y', `${elem.dataset.y}px`);
}

function moveSelectedCity(key, multiplier) {
    this.moveElem(selectedCity, key, multiplier),
    this.updateCitiesExport();
}

function moveSelectedSpace(key, multiplier) {
    this.moveElem(selectedSpace, key, multiplier),
    this.updateRoutesExport();
}

function rotateSelectedSpace(key, multiplier) {
    let shift = 0;
    switch (key) {
        case 'ArrowUp':
            case 'ArrowRight':
            shift = 1;
            break;
        case 'ArrowLeft':
        case 'ArrowDown':
            shift = -1;
            break;
    }

    selectedSpace.dataset.a = Number(selectedSpace.dataset.a) + shift * multiplier;
    selectedSpace.style.setProperty('--a', `${selectedSpace.dataset.a}deg`);

    this.updateRoutesExport();
}

function updateCitiesExport() {
    const entries = Array.from(document.querySelectorAll('.city'), ({dataset}) => {
        const city = {
            name: dataset.name,
            x: Number(dataset.x),
            y: Number(dataset.y),
            ...JSON.parse(dataset.optionalFields),
        };
        return `    ${JSON.stringify(dataset.id)}: ${JSON.stringify(city)}`;
    });
    document.getElementById('cities-export').value = `{\n${entries.join(',\n')}\n}\n`;
}

function getSpacesOfRoute(routeId) {
    return Array.from(document.querySelectorAll(`[id^="route-spaces-route${routeId}-space"]`));
}

function updateRouteClasses(routeId) {
    const {color, tunnel, locomotives, mountain = 0} = routesById.get(routeId);
    const colorName = COLORS[color + 1];
    getSpacesOfRoute(routeId).forEach((space, index) => {
        space.dataset.color = colorName;
        space.textContent = colorName;
        space.classList.toggle('tunnel', tunnel);
        space.classList.toggle('locomotive', index < locomotives);
        space.classList.toggle('mountain', index < mountain);
    });
}

function updateRoutesExport() {
    const entries = Array.from(routesById, ([id, route]) => {
        const {from, to, color, tunnel, locomotives, ...options} = route;
        const fields = [
            `        "from": ${Math.min(from, to)}`,
            `        "to": ${Math.max(from, to)}`,
            `        "color": ${color}`,
        ];
        const spaces = getSpacesOfRoute(id).map(({dataset}) => {
            const space = {x: Number(dataset.x), y: Number(dataset.y), angle: Number(dataset.a)};
            if (dataset.top === 'true') {
                space.top = true;
            }
            return `            ${JSON.stringify(space)}`;
        });
        if (spaces.length) {
            fields.push(`        "spaces": [\n${spaces.join(',\n')}
        ]`);
        }
        if (tunnel) {
            fields.push('        "tunnel": true');
        }
        if (locomotives !== 0) {
            fields.push(`        "locomotives": ${locomotives}`);
        }
        Object.entries(SPECIFIC_ROUTE_ARGUMENTS).forEach(([name, {defaultValue}]) => {
            const value = options[name] ?? defaultValue;
            const encoded = JSON.stringify(value);
            if (encoded !== JSON.stringify(defaultValue)) {
                fields.push(`        ${JSON.stringify(name)}: ${encoded}`);
            }
        });
        return `    ${JSON.stringify(String(id))}: {\n${fields.join(',\n')}\n    }`;
    });
    document.getElementById('routes-export').value = entries.length ? `{\n${entries.join(',\n')}
}\n` : '{}\n';
}

function clearRoutes() {
    routesById.clear();
    document.getElementById('route-spaces').replaceChildren();
}

function eraseAllRoutes() {
    unselectCity();
    unselectSpace();
    clearRoutes();
    updateRoutesExport();
}

const DEFAULT_PX_BETWEEN_SPACES = 69;

function createNewCity() {
    const cityIdInput = document.getElementById('new-city-id');
    const cityNameInput = document.getElementById('new-city-name');

    this.addCity(cityIdInput.value, cityNameInput.value, 0, 0);
}

function createNewRoute() {
    let id = 1;
    while (routesById.has(id)) {
        id++;
    }

    const from = document.getElementById('new-route-from').value;
    const to = document.getElementById('new-route-to').value;
    const fromDiv = document.getElementById(`city-${from}`);
    const toDiv = document.getElementById(`city-${to}`);
    const spacesInput = document.getElementById('new-route-spaces');
    if (!fromDiv || !toDiv || !spacesInput.reportValidity()) {
        return;
    }

    const fromX = Number(fromDiv.dataset.x);
    const fromY = Number(fromDiv.dataset.y);
    const toX = Number(toDiv.dataset.x);
    const toY = Number(toDiv.dataset.y);

    const angle = Math.floor(Math.atan2(toY - fromY, toX - fromX) * 180 / Math.PI);
    const routeCenterX = (toX + fromX) / 2;
    const routeCenterY = (toY + fromY) / 2;

    const spaceCount = spacesInput.valueAsNumber;
    const centerIndex = (spaceCount - 1) / 2;
    const spaces = [];
    for (let i = 0; i < spaceCount; i++) {
        const distance = (i - centerIndex) * DEFAULT_PX_BETWEEN_SPACES;
        const x = Math.round(Math.cos(angle * Math.PI / 180) * distance + routeCenterX);
        const y = Math.round(Math.sin(angle * Math.PI / 180) * distance + routeCenterY);
        spaces.push({x, y, angle});
    }

    const options = {};
    for (const [name, definition] of Object.entries(SPECIFIC_ROUTE_ARGUMENTS)) {
        if (definition.checkbox || document.querySelector(`[data-route-argument="${name}"]`).hidden) {
            continue;
        }
        const value = readRouteOption(document.getElementById(`new-${definition.input}`), definition.defaultValue);
        if (value === undefined) {
            return;
        }
        options[name] = value;
    }

    addRoute(id, {
        from: Number(from),
        to: Number(to),
        color: Number(document.getElementById('new-route-color').value),
        spaces,
        tunnel: document.getElementById('new-route-tunnel').checked,
        locomotives: Number(document.getElementById('new-route-locomotives').value),
        ...options,
    });
    updateRoutesExport();
}
