<?php

use Bga\Games\TicketToRideEurope\Objects\BigCity;
use Bga\Games\TicketToRideEurope\Objects\Map;

require_once(__DIR__.'/destinations.php');

class EuropeMap extends Map {
    public function __construct(array $cities, array $routes, array $settings) {
        parent::__construct($cities, $routes, getAllDestinations(), settings: $settings);
    }
    
    /**
     * Return the number of destinations cards shown at the beginning, for each deck.
     */
    function getInitialDestinationPick(int $expansionValue): array {
        switch ($expansionValue) {
            case 2:
                return [
                    'deckbig' => 2, 
                    'deck' => 5,
                ];
            case 3:
                return [
                    'deckbig' => 0, 
                    'deck' => 5,
                ];
            default:
                return [
                    'deckbig' => 1, 
                    'deck' => 3,
                ];
        }
    }
    
    /**
     * Return the minimum number of destinations cards to keep at the beginning.
     */
    function getInitialDestinationMinimumKept(int $expansionValue): int {
        switch ($expansionValue) {
            case 2:
                return 3;
            default:
                return 2;
        }
    }
    
    /**
     * Return the number of destinations cards shown at pick destination action.
     */
    function getAdditionalDestinationCardNumber(int $expansionValue): int {
        switch ($expansionValue) {
            case 3:
                return 4;
            default:
                return 3;
        }
    }

    function getBigCities(int $expansionValue): array {
        return $expansionValue === 3
            ? array_map(fn(array $city) => new BigCity(...$city), $this->mapSpecificSettings['bigCityHighlights'])
            : [];
    }

    function getPreloadImages(int $expansionValue): array {
        switch ($expansionValue) {
            case 1:
            case 2:
                return ['destinations-1-1.jpg', 'destinations-2-1.jpg'];
            case 3:
                return ['destinations-1-1.jpg'];
            default:
                return ['destinations-1-0.jpg', 'destinations-2-0.jpg'];
        }
    }
    
    /**
     * List the destination tickets that will be used for the game.
     */
    function getDestinationToGenerate(int $expansionValue): array {
        $destinationsBig = [];
        $destinations = [];
        $expansion = $expansionValue;

        switch ($expansion) {
            case 1:
                $baseBig = getBaseBigDestinations();
                $big = get1912BigDestinations(); 

                $bigIdsFromBaseIds = array_keys(array_filter($big, fn($destination) => array_any($baseBig, fn($baseDestination) => 
                    ($destination->from === $baseDestination->from && $destination->to === $baseDestination->to) || 
                    ($destination->from === $baseDestination->to && $destination->to === $baseDestination->from)
                )));


                $baseSmall = getBaseSmallDestinations();
                $small = get1912SmallDestinations(); 

                $smallIdsFromBaseIds = array_keys(array_filter($small, fn($destination) => array_any($baseSmall, fn($baseDestination) => 
                    ($destination->from === $baseDestination->from && $destination->to === $baseDestination->to) || 
                    ($destination->from === $baseDestination->to && $destination->to === $baseDestination->from)
                )));

                $smallIdsExpanded = array_merge($smallIdsFromBaseIds, $this->mapSpecificSettings['expandedDestinationIds']);

                foreach ($bigIdsFromBaseIds as $typeArg) {
                    $destinationsBig[] = [ 'type' => 2, 'type_arg' => $typeArg, 'nbr' => 1];
                }
                foreach($smallIdsExpanded as $typeArg) {
                    $destinations[] = [ 'type' => 1, 'type_arg' => $typeArg, 'nbr' => 1];
                }
                break;
            case 2:
                $big = get1912BigDestinations();
                $small = get1912SmallDestinations(); 
                foreach ($big as $typeArg => $destination) {
                    $destinationsBig[] = [ 'type' => 2, 'type_arg' => $typeArg, 'nbr' => 1];
                }
                foreach ($small as $typeArg => $destination) {
                    $destinations[] = [ 'type' => 1, 'type_arg' => $typeArg, 'nbr' => 1];
                }
                break;
            case 3:
                $small = get1912SmallDestinations(); 
                foreach($small as $typeArg => $destination) {
                    if (in_array($destination->from, $this->bigCities) || in_array($destination->to, $this->bigCities)) {
                        $destinations[] = [ 'type' => 1, 'type_arg' => $typeArg, 'nbr' => 1];
                    }
                }
                break;
            default:
                $big = getBaseBigDestinations();
                $small = getBaseSmallDestinations();
                foreach ($big as $typeArg => $destination) {
                    $destinationsBig[] = [ 'type' => 2, 'type_arg' => $typeArg, 'nbr' => 1];
                }
                foreach ($small as $typeArg => $destination) {
                    $destinations[] = [ 'type' => 1, 'type_arg' => $typeArg, 'nbr' => 1];
                }
                break;
        }

        return [
            'deckbig' => $destinationsBig,
            'deck' => $destinations, 
        ];
    }
}

function getMap(array $cities, array $routes, array $settings): Map {
    return new EuropeMap($cities, $routes, $settings);
}

?>
