<?php

use Bga\Games\TicketToRideEurope\Objects\City;
use Bga\Games\TicketToRideEurope\Objects\Map;
use Bga\Games\TicketToRideEurope\Objects\Route;

function loadMap(string $mapCode): Map {
    require_once __DIR__."/../../modules/maps/$mapCode/map.php";
    return getMap(loadMapCities($mapCode), loadMapRoutes($mapCode), loadMapJson($mapCode, 'map'));
}

/** @return Route[] */
function loadMapRoutes(string $mapCode): array {
    return array_map(Route::fromData(...), loadMapJson($mapCode, 'routes'));
}

/** @return City[] */
function loadMapCities(string $mapCode): array {
    $cityData = loadMapJson($mapCode, 'cities');
    return array_map(fn(array $city) => new City(...$city), $cityData);
}

function loadMapJson(string $mapCode, string $file): array {
    $json = file_get_contents(__DIR__."/../../data/maps/$mapCode/$file.json");
    return json_decode($json, true, flags: JSON_THROW_ON_ERROR);
}
