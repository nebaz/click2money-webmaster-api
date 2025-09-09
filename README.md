# click2money API Integration

## Installation

To use the library, install it through [npm](https://npmjs.com)

```shell
npm install --save click2money-webmaster-api
```

## Usage
    const Click2moneyApi = require('click2money-webmaster-api');
    const api = new Click2moneyApi(webmasterId, email, password);
    let balance = await api.getBalance();

## API
* getBalance(): Object
* getOffersData(Array< offerId >?, Object filter?): Object
* getSubscriptions(Array< offerId >?): Object
* getOfferLinkByOfferId(int offerId): Object
* getStatisticsOffers(timestamp dateFrom, timestamp dateTo, int offerId?, string subid?, Array group?): Object
* createStream(int offerId): Object
* apiRequest(method, params) - native click2money api request
