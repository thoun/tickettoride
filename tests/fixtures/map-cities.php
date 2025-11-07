<?php

use Bga\Games\TicketToRideMaps\Objects\City;

/** @return City[] */
function loadMapCities(string $mapCode): array {
    $json = file_get_contents(__DIR__."/../../data/maps/$mapCode/cities.json");
    $cityData = json_decode($json, true, flags: JSON_THROW_ON_ERROR);
    return array_map(fn(array $city) => new City(...$city), $cityData);
}
