<?php

use Bga\Games\TicketToRide\Objects\City;

/** @return City[] */
function loadMapCities(string $mapCode): array {
    $cityData = loadMapJson($mapCode, 'cities');
    return array_map(fn(array $city) => new City(...$city), $cityData);
}

function loadMapJson(string $mapCode, string $file): array {
    $json = file_get_contents(__DIR__."/../../data/maps/$mapCode/$file.json");
    return json_decode($json, true, flags: JSON_THROW_ON_ERROR);
}
