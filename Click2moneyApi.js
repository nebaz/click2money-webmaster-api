const fetch = require('node-fetch');
const API_URL = 'https://api2.click2.money/api/v2/';
const LIMIT = 100;

class Click2moneyApi {

  constructor(userId, token) {
    this.userId = userId;
    this.token = token;
  }

  #formatDate(timestamp) {
    let mm = new Date(timestamp).getMonth() + 1;
    let dd = new Date(timestamp).getDate();
    return [new Date(timestamp).getFullYear(), (mm > 9 ? '' : '0') + mm, (dd > 9 ? '' : '0') + dd].join('-');
  }

  async getBalance() {
    let result = await this.apiRequest('wallet/getBalances/' + this.userId);
    if (!result.ok) {
      return {ok: false, errorMessage: result.errorMessage};
    }
    let availableBalance = result.result;
    result = await this.apiRequest('wallet/GetUnconfirmedBalances/' + this.userId);
    if (!result.ok) {
      return {ok: false, errorMessage: result.errorMessage};
    }
    let holdAdv = result.result;
    return {ok: true, result: {availableBalance, holdAdv}};
  }

  async getOffersData(offerIds = [], filter = {}) {
    let method = 'Offer/List';
    filter.itemsPerPage = LIMIT;
    if (Array.isArray(offerIds)) {
      filter.offers = offerIds;
    }
    let result = [];
    let page = 0;
    let apiData;
    do {
      filter.pageNumber = page;
      apiData = await this.apiRequest(method, {filter});
      if (apiData.ok && Array.isArray(apiData?.result.items)) {
        result = result.concat(apiData.result.items);
        page++;
      } else {
        return apiData;
      }
    } while (page * LIMIT < apiData.result.itemsCount);
    return {ok: true, result};
  }

  async getSubscriptions(offerIds) {
    let method = 'Stream/All';
    let filter = {isArchived: false, itemsPerPage: LIMIT};
    if (Array.isArray(offerIds)) {
      filter.offers = offerIds;
    }
    let result = [];
    let page = 0;
    let apiData;
    do {
      filter.pageNumber = page;
      apiData = await this.apiRequest(method, {filter});
      if (!apiData.ok) {
        return apiData;
      }
      if (Array.isArray(apiData?.result.items)) {
        result = result.concat(apiData.result.items);
        page++;
      }
    } while (page * LIMIT < apiData?.result.itemsCount);
    return {ok: true, result};
  }

  async getOfferLinkByOfferId(offerId) {
    let links = await this.getOfferLinksByOfferId(offerId);
    if (!links.ok) {
      return links;
    }
    return {ok: true, result: links.result[0].link};
  }

  async getOfferLinksByOfferId(offerId) {
    let method = 'Stream/All';
    let params = {
      filter: {
        offers: [offerId]
      }
    };
    let {ok, result, errorMessage} = await this.apiRequest(method, params);
    if (ok && Array.isArray(result?.items)) {
      result.items = result.items.filter(it => !it.archived && it.offers?.[0].allowed);
      if (!result.items.length) {
        await this.createStream(offerId);
        ({ok, result} = await this.apiRequest(method, params));
        result.items = result.items.filter(it => !it.archived && it.offers?.[0].allowed);
      }
      if (result.items.length) {
        return {ok, result: result.items.map(it => ({channelId: it.id, link: 'https://ldrdct.net/go/' + it.displayId}))};
      }
    }
    return {ok: false, errorMessage};
  }

  /**
   * short grouped statistics by offer
   * @return Array < {offerId,clicks,leadsOpen,...} >
   */
  async getStatisticsOffers(dateFrom, dateTo, offerId = null, subid = null, group = ['Offer', null]) {
    let method = 'Stat/Shared';
    let params = {
      filter: {
        userId: this.userId,
        from: this.#formatDate(dateFrom),
        to: this.#formatDate(dateTo) + 'T20:59:59',
        pageNumber: 0,
        currencyId: 10,
        webFields: {},
        itemsPerPage: LIMIT
      }
    };
    params.filter.groups = [group[0]];
    params.filter.groupBy = group[1];

    if (offerId) {
      params.filter.offers = [offerId];
    }
    if (subid) {
      params.filter.webFields.subId1 = subid;
    }
    let {ok, result, errorMessage} = await this.apiRequest(method, params);
    if (ok && Array.isArray(result?.items)) {
      result.items.map(item => {
        item.clicks = item.uniqueClicks;
        item.backUrlCount = item.trafficBackClicks;
        item.leads = item.totalLeads;
        item.cr = item.conversionRate;
        item.ar = item.approveRate;
        item.leadsRejected = item.rejectClicks;
        item.leadsOpen = item.holdClicks;
        item.leadsApproved = item.payClicks;
        item.commissionRejected = item.rejectPayout;
        item.commissionOpen = item.holdPayout;
        item.commissionApproved = item.payPayout;
      });
      return {ok, result: result.items};
    }
    return {ok: false, errorMessage};
  }

  async createStream(offerId) {
    let {result: offers} = await this.getOffersData([offerId]);
    if (!offers.length) {
      return {ok: false};
    }
    let landingId = offers[0].landingPages?.[0].id;
    let method = 'Stream/Create';
    let params = {landingPages: {[offerId]: [landingId]}};
    let {ok, result, errorMessage} = await this.apiRequest(method, params);
    if (ok && result?.success) {
      return {ok};
    } else {
      return {ok, errorMessage};
    }
  }

  /**
   * @Deprecated
   */
  async #login() {
    try {
      const LOGIN_URL = 'https://keycloak.click2.money/realms/production/protocol/openid-connect/token';
      let result = await (await fetch(LOGIN_URL, {
        method: 'POST',
        headers: {'Content-Type': 'application/x-www-form-urlencoded'},
        body: 'grant_type=password&client_id=front-client&scope=email%20openid&username=' + this.email + '&password=' + this.password
      })).json();
      if (!result || !result.access_token) {
        console.error('click2money login error', result);
        return {ok: false, errorMessage: result?.error_description};
      }
      this.token = result.access_token;
      setTimeout(() => this.token = null, 3500 * 1000);
      return {ok: true, result: result.access_token};
    } catch (e) {
      console.error('click2money login error', e);
      return {ok: false, errorMessage: e?.message};
    }
  }

  async apiRequest(method, params) {
    // console.info('Click2moneyApiRequest', new Date().toLocaleString(), method, params);
    try {
      let result = await (await fetch(API_URL + method, {
        method: 'POST',
        headers: {'Content-Type': 'application/json', authorization: 'Bearer ' + this.token},
        body: JSON.stringify(params)
      })).json();
      // console.info('Click2moneyApiResponse', new Date().toLocaleString(), result);
      if (!result || result.errors || !result.body) {
        console.error('click2money api error', result);
        return {ok: false, errorMessage: result?.errors};
      }
      return {ok: true, result: result.body};
    } catch (e) {
      console.error('click2money api error', e);
      return {ok: false, errorMessage: e?.message};
    }
  }

  hasNextPage(apiResult, pageNumber) {
    return apiResult.itemsCount > LIMIT * pageNumber;
  }

}

module.exports = Click2moneyApi;
